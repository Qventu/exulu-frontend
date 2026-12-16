"use client";

/**
 * ItemsTable — full-width items table for the workspace Items tab.
 * Search readiness comes from passages and active jobs, independently of optional processing.
 *
 * Inventory items handled here: 16 (paginated query), 17 (row content +
 * selection navigates to ?item=), 18 (select-all / per-row selection),
 * 24 (URL-driven search), 25 (pagination controls), 26 (loading / error /
 * keep-previous-data), 26a (no-matches state with Clear filters), 14
 * (no-items empty state with "Add your first item").
 *
 * Below md the table renders as a card list (responsive.md T1).
 */

import { ChevronRight } from "@/components/icons";
import { FirstItem } from "./first-item";
import { FixItem, HealthContext } from "./search-workspace";
import { Status } from "../../components/books";
import { useKnowledgeWrite } from "@/app/(application)/data/use-knowledge-write";
import { motion, useReducedMotion } from "framer-motion";

import { isDemoMode } from "@/lib/demo/flag";
import { useApolloClient, useMutation } from "@apollo/client";
import { ExclamationTriangleIcon } from "@radix-ui/react-icons";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  DoubleArrowLeftIcon,
} from "@radix-ui/react-icons";
import { Filter as FilterIcon, Search, X } from "@/components/icons";
import { useTranslations } from "next-intl";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import * as React from "react";

import { FavoriteToggle } from "@/components/primitives/favorite-toggle";
import { RelativeTime } from "@/components/primitives/relative-time";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

import { BulkAccessDialog } from "@/components/widgets/bulk-access-dialog";
import { ItemsActionBar } from "@/components/widgets/items-action-bar";
import { cn } from "@/lib/utils";
import type { Item } from "@EXULU_SHARED/models/item";
import type { Context } from "@/types/models/context";

import {
  itemGlobalId,
  useContextItems,
  useContextItemFavourites,
} from "../../hooks";

import { ItemsEmpty } from "./items-empty";
import { BULK_UPDATE_ITEM_RBAC, DELETE_ITEM, UPDATE_ITEM } from "../../queries";

// TableRow forwards its ref, so framer-motion can drive it as a <tr>.
const MotionTableRow = motion.create(TableRow);

export interface ItemsTableProps {
  context: Context;
  archived: boolean;
  page: number;
  search: string;
  advancedFilters: unknown[];
  selectedItemId: string | null;
  activeFiltersCount: number;
  /** `?mine=1` (Task 13): narrows the list to the current user's own items
   *  and shows the dismissible "Created by me" chip. */
  mine?: boolean;
  onSelect: (id: string | null) => void;
  onPageChange: (page: number) => void;
  onOpenFilters: () => void;
  onClearFilters: () => void;
  /** Dismiss the "Created by me" chip only — leaves advanced filters intact.
   *  Falls back to onClearFilters when unset (defensive; callers should
   *  always pass it when `mine` can be true). */
  onClearMine?: () => void;
  onOpenCreate: (draft?: Record<string, string>) => void;
  onOpenImport: () => void;
  viewSwitch: React.ReactNode;
}

export function ItemsTable({
  context,
  archived,
  page,
  search,
  advancedFilters,
  selectedItemId,
  activeFiltersCount,
  mine = false,
  onSelect,
  onPageChange,
  onOpenFilters,
  onClearFilters,
  onClearMine,
  onOpenCreate,
  onOpenImport,
  viewSwitch,
}: ItemsTableProps) {
  const canWrite = useKnowledgeWrite();
  const t = useTranslations("knowledge");
  const reduceMotion = useReducedMotion();
  // The mobile list's staggered entrance (the table rows carry their own).
  const demoEntrance = isDemoMode() && !reduceMotion;
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const client = useApolloClient();

  const [selection, setSelection] = React.useState<Set<string>>(new Set());
  const [accessDialogOpen, setAccessDialogOpen] = React.useState(false);

  // local search state echoed to URL on debounce
  const [searchInput, setSearchInput] = React.useState(search);
  React.useEffect(() => setSearchInput(search), [search]);

  const debouncedSearch = React.useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );
  const onSearchChange = (value: string) => {
    setSearchInput(value);
    if (debouncedSearch.current) clearTimeout(debouncedSearch.current);
    debouncedSearch.current = setTimeout(() => {
      const url = new URLSearchParams(params?.toString() ?? "");
      if (value.length > 0) url.set("search", value);
      else url.delete("search");
      url.delete("page");
      const q = url.toString();
      router.replace(q ? `${pathname}?${q}` : pathname, { scroll: false });
    }, 300);
  };

  const health = React.useContext(HealthContext);
  const u = useTranslations("knowledge.studio");
  const { items, pageInfo, loading, error, refetch } = useContextItems({
    context: context.id,
    fileFields: context.fields
      .filter((f) => f.type === "file")
      .map((f) => f.name),
    page,
    search,
    archived,
    advancedFilters,
    mine,
  });

  // A fast job may complete between polls. Refresh the page whenever the
  // number of missing passages changes, including during a batch import.
  const previous = React.useRef<{
    missing?: number | null;
    pending?: number | null;
  }>({});
  React.useEffect(() => {
    const { missing, pending } = previous.current;
    if (
      (missing != null && missing !== health.stuck_count) ||
      (pending && !health.indexing_count)
    )
      refetch();
    previous.current = {
      missing: health.stuck_count,
      pending: health.indexing_count,
    };
  }, [health.indexing_count, health.stuck_count, refetch]);
  // Favourite star per row — shared store, so the detail-header star and the
  // /data favourites grid stay in sync with toggles made here.
  const { isFavorite, toggleFavorite } = useContextItemFavourites();
  const handleToggleFavorite = React.useCallback(
    (globalId: string) => {
      void toggleFavorite(globalId).catch(() => {
        // Optimistic state already reverted in the hook.
      });
    },
    [toggleFavorite],
  );

  // Wipe selection when the result set fundamentally changes (page/view).
  React.useEffect(() => {
    setSelection(new Set());
  }, [archived, page, search, advancedFilters, mine]);

  const toggleAll = (checked: boolean) => {
    if (checked)
      setSelection(
        new Set(items.map((i) => i.id).filter((id): id is string => !!id)),
      );
    else setSelection(new Set());
  };

  const toggleOne = (id: string, checked: boolean) => {
    setSelection((prev) => {
      const next = new Set(prev);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  };

  const [updateItem, updateItemResult] = useMutation(UPDATE_ITEM(context.id));
  const [deleteItem, deleteItemResult] = useMutation(
    DELETE_ITEM(context.id, []),
  );

  const handleBulkArchive = async () => {
    await Promise.all(
      Array.from(selection).map((id) =>
        updateItem({ variables: { id, input: { archived: true } } }),
      ),
    );
    setSelection(new Set());
    refetch();
  };
  const handleBulkUnarchive = async () => {
    await Promise.all(
      Array.from(selection).map((id) =>
        updateItem({ variables: { id, input: { archived: false } } }),
      ),
    );
    setSelection(new Set());
    refetch();
  };
  const handleBulkDelete = async () => {
    await Promise.all(
      Array.from(selection).map((id) => deleteItem({ variables: { id } })),
    );
    setSelection(new Set());
    refetch();
    // Apollo cache reconcile — eviction is generic since queries are dynamic.
    client.cache.gc();
  };

  // ---- Render branches -------------------------------------------------

  if (error) {
    return (
      <Alert variant="destructive">
        <ExclamationTriangleIcon className="size-4" />
        <AlertTitle>{t("workspace.items.errorTitle")}</AlertTitle>
        <AlertDescription>
          {error.message ?? t("workspace.items.errorDescription")}
        </AlertDescription>
      </Alert>
    );
  }

  const hasFilters = activeFiltersCount > 0 || search.length > 0;
  const showSkeleton = loading && items.length === 0;
  const showEmpty = !loading && items.length === 0;

  if (
    showEmpty &&
    !hasFilters &&
    page === 1 &&
    !archived &&
    canWrite &&
    !isDemoMode() &&
    health.management
  )
    return <FirstItem context={context} create={onOpenCreate} />;

  return (
    <div
      className="flex min-h-0 flex-1 flex-col gap-4"
      data-demo-id="knowledge-items"
    >
      {/* Toolbar: search, Filters, view switch */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-0 flex-1 md:max-w-[280px]">
          <Search
            aria-hidden="true"
            className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            type="search"
            value={searchInput}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={t("workspace.items.searchPlaceholder")}
            aria-label={t("workspace.items.searchPlaceholder")}
            className="rounded-lg pl-9 text-base md:text-sm"
          />
        </div>
        <Button
          type="button"
          variant="outline"
          className="rounded-lg max-md:px-3"
          onClick={onOpenFilters}
          aria-label={t("workspace.items.filters")}
        >
          <FilterIcon aria-hidden="true" className="size-4 md:mr-2" />
          <span className="hidden md:inline">
            {t("workspace.items.filters")}
          </span>
          {activeFiltersCount > 0 && (
            <span className="ml-2 inline-flex size-5 items-center justify-center rounded-full bg-primary text-xs font-medium text-primary-foreground">
              {activeFiltersCount}
            </span>
          )}
        </Button>
        {activeFiltersCount > 0 && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onClearFilters}
          >
            {t("workspace.items.clearFilters")}
          </Button>
        )}
        {/* "?mine=1" (Task 13, memory redesign spec §4.3) — the "All my
            memories" link lands here. Dismissing only clears the `mine`
            param via onClearMine — it must NOT also wipe the user's
            advanced filters, so it's kept separate from onClearFilters. */}
        {mine && (
          <Badge variant="secondary" className="gap-1 py-1">
            {t("workspace.items.mine")}
            <button
              type="button"
              onClick={onClearMine ?? onClearFilters}
              aria-label={t("workspace.items.clearMine")}
              className="ml-0.5 rounded-full hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
            >
              <X className="size-3" aria-hidden="true" />
            </button>
          </Badge>
        )}
        <div className="w-full md:ml-auto md:w-auto">{viewSwitch}</div>
      </div>

      {/* Selection action bar (sticky) */}
      {canWrite && selection.size > 0 && (
        <ItemsActionBar
          archived={archived}
          count={selection.size}
          onArchive={handleBulkArchive}
          onUnarchive={handleBulkUnarchive}
          onDelete={handleBulkDelete}
          pending={updateItemResult.loading || deleteItemResult.loading}
          onSetAccess={() => setAccessDialogOpen(true)}
          onClear={() => setSelection(new Set())}
        />
      )}
      {canWrite && (
        <BulkAccessDialog
          open={accessDialogOpen}
          onOpenChange={setAccessDialogOpen}
          mutation={BULK_UPDATE_ITEM_RBAC(context.id)}
          ids={Array.from(selection)}
          onApplied={() => {
            setSelection(new Set());
            refetch();
          }}
        />
      )}

      {/* Skeleton / Empty / Table */}
      {showSkeleton ? (
        <div className="flex flex-col gap-2">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-12 w-full" />
          ))}
        </div>
      ) : showEmpty ? (
        <ItemsEmpty
          hasFilters={hasFilters}
          onClearFilters={onClearFilters}
          onCreate={archived || !canWrite ? undefined : onOpenCreate}
          onImport={archived || !canWrite ? undefined : onOpenImport}
        />
      ) : (
        <>
          {/* Desktop table */}
          <div className="hidden overflow-hidden md:block [&_th]:h-10 [&_th]:bg-muted/70 [&_th]:text-xs [&_td]:py-3 [&_td]:text-[13px]">
            <Table>
              <TableHeader>
                <TableRow>
                  {canWrite && (
                    <TableHead className="w-10">
                      <Checkbox
                        checked={
                          items.length > 0 && selection.size === items.length
                            ? true
                            : selection.size > 0
                              ? "indeterminate"
                              : false
                        }
                        onCheckedChange={(v) => toggleAll(v === true)}
                        aria-label={t("workspace.items.selectAll")}
                      />
                    </TableHead>
                  )}
                  <TableHead>{t("workspace.items.columns.name")}</TableHead>
                  <TableHead>{t("workspace.items.columns.tags")}</TableHead>
                  <TableHead>{u("status")}</TableHead>
                  <TableHead>{t("workspace.items.columns.updated")}</TableHead>
                  <TableHead className="w-10" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((item, index) => {
                  const id = item.id ?? "";
                  const globalId = itemGlobalId(context.id, id);
                  return (
                    <ItemRow
                      context={context}
                      key={id}
                      index={index}
                      item={item}
                      selected={selection.has(id)}
                      active={selectedItemId === id}
                      onToggle={canWrite ? (v) => toggleOne(id, v) : undefined}
                      onOpen={() => onSelect(id)}
                      favorited={isFavorite(globalId)}
                      onToggleFavorite={() => handleToggleFavorite(globalId)}
                    />
                  );
                })}
              </TableBody>
            </Table>
          </div>

          {/* Mobile card list (T1) */}
          <ul className="flex flex-col gap-2 md:hidden">
            {items.map((item, index) => {
              const id = item.id ?? "";
              const globalId = itemGlobalId(context.id, id);
              return (
                <motion.li
                  key={id}
                  initial={demoEntrance ? { opacity: 0, y: 6 } : false}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{
                    duration: 0.24,
                    delay: Math.min(index, 8) * 0.06,
                    ease: "easeOut",
                  }}
                >
                  <ItemCard
                    context={context}
                    item={item}
                    index={index}
                    selected={selection.has(id)}
                    active={selectedItemId === id}
                    onToggle={canWrite ? (v) => toggleOne(id, v) : undefined}
                    onOpen={() => onSelect(id)}
                    favorited={isFavorite(globalId)}
                    onToggleFavorite={() => handleToggleFavorite(globalId)}
                  />
                </motion.li>
              );
            })}
          </ul>

          {/* Footer pagination */}
          <div className="flex flex-col items-center justify-between gap-2 px-1 py-2 text-sm sm:flex-row">
            <div className="text-muted-foreground">
              {t("workspace.items.footer.summary", {
                selected: selection.size,
                shown: items.length,
                total: pageInfo.itemCount,
              })}
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="icon"
                className="size-11 md:size-8"
                onClick={() => onPageChange(1)}
                disabled={!pageInfo.hasPreviousPage || loading}
                aria-label={t("workspace.items.firstPage")}
              >
                <DoubleArrowLeftIcon className="size-4" />
              </Button>
              <Button
                variant="outline"
                size="icon"
                className="size-11 md:size-8"
                onClick={() => onPageChange(Math.max(1, page - 1))}
                disabled={!pageInfo.hasPreviousPage || loading}
                aria-label={t("workspace.items.previousPage")}
              >
                <ChevronLeftIcon className="size-4" />
              </Button>
              <span className="px-2 text-muted-foreground">
                {t("workspace.items.pageOf", {
                  current: pageInfo.currentPage || page,
                  total: pageInfo.pageCount || 1,
                })}
              </span>
              <Button
                variant="outline"
                size="icon"
                className="size-11 md:size-8"
                onClick={() => onPageChange(page + 1)}
                disabled={!pageInfo.hasNextPage || loading}
                aria-label={t("workspace.items.nextPage")}
              >
                <ChevronRightIcon className="size-4" />
              </Button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------

interface RowProps {
  context: Context;
  /** Position in the list, for the demo's staggered entrance. */
  index: number;
  item: Item;
  selected: boolean;
  active: boolean;
  onToggle?: (checked: boolean) => void;
  onOpen: () => void;
  favorited: boolean;
  onToggleFavorite: () => void;
}

function Format({ context, item }: Pick<RowProps, "context" | "item">) {
  const field = context.fields.find((f) => f.type === "file" && item[f.name]);
  const ext = field
    ? String(item[field.name]).split(".").pop()?.toUpperCase().slice(0, 4)
    : "";
  return (
    <span
      aria-hidden
      className={cn(
        "inline-flex h-[30px] w-[26px] shrink-0 items-end justify-center rounded border pb-0.5 text-[9px] font-semibold",
        ext === "PDF"
          ? "border-red-500/30 bg-red-500/10 text-red-600"
          : ext
            ? "border-blue-500/30 bg-blue-500/10 text-blue-600"
            : "bg-muted text-muted-foreground",
      )}
    >
      {ext || "TXT"}
    </span>
  );
}
function useStateForItem(context: Context, item: Item) {
  const health = React.useContext(HealthContext);
  if (!context.embedder?.model) return "records";
  if (item.chunks_count && item.chunks_count > 0) return "searchable";
  return health.indexing_ids?.includes(item.id ?? "") ? "pending" : "review";
}
function ItemRow({
  context,
  item,
  index,
  selected,
  active,
  onToggle,
  onOpen,
  favorited,
  onToggleFavorite,
}: RowProps) {
  const t = useTranslations("knowledge");
  const reduceMotion = useReducedMotion();
  // Demo only: chapter 3's list fills under "Die Aufnahme läuft"; rows
  // enter one after another instead of all at once. Off outside the demo
  // and under reduced motion.
  const demoEntrance = isDemoMode() && !reduceMotion;
  const rawTags: unknown = item.tags;
  const tags: string[] = Array.isArray(rawTags)
    ? (rawTags as string[])
    : typeof rawTags === "string" && rawTags.length > 0
      ? rawTags.split(",")
      : [];
  const state = useStateForItem(context, item);
  const [expanded, expand] = React.useState(false);

  return (
    <>
      <MotionTableRow
        data-state={selected ? "selected" : undefined}
        className={cn(
          "cursor-pointer transition-colors",
          active && "bg-accent/50",
          state === "review" && "bg-amber-500/[.05]",
        )}
        initial={demoEntrance ? { opacity: 0, y: 6 } : false}
        animate={{ opacity: 1, y: 0 }}
        transition={{
          duration: 0.24,
          delay: Math.min(index, 8) * 0.06,
          ease: "easeOut",
        }}
      >
        {onToggle && (
          <TableCell onClick={(e) => e.stopPropagation()}>
            <Checkbox
              checked={selected}
              onCheckedChange={(v) => onToggle(v === true)}
              aria-label={t("workspace.items.selectRow")}
            />
          </TableCell>
        )}
        <TableCell onClick={onOpen} className="font-medium">
          <button
            type="button"
            className="flex items-center gap-3 text-left text-sm hover:text-primary"
          >
            <Format context={context} item={item} />
            <span className="max-w-[30vw] truncate">
              {item.name ?? item.external_id ?? t("workspace.items.untitled")}
            </span>
          </button>
        </TableCell>
        <TableCell onClick={onOpen}>
          <div className="flex flex-wrap gap-1">
            {tags.slice(0, 3).map((tag, i) => (
              <Badge key={i} variant="secondary" className="text-xs">
                {tag}
              </Badge>
            ))}
            {tags.length > 3 && (
              <span className="text-xs text-muted-foreground">
                +{tags.length - 3}
              </span>
            )}
          </div>
        </TableCell>
        <TableCell>
          {state === "review" ? (
            <button
              type="button"
              aria-expanded={expanded}
              className="flex items-center gap-1"
              onClick={() => expand(!expanded)}
            >
              <Status state={state} />
              <ChevronRight className="size-3" />
            </button>
          ) : (
            <Status state={state} />
          )}
        </TableCell>
        <TableCell onClick={onOpen} className="text-muted-foreground">
          {item.updatedAt ? <RelativeTime date={item.updatedAt} /> : null}
        </TableCell>
        <TableCell onClick={(e) => e.stopPropagation()} className="text-right">
          <FavoriteToggle
            pressed={favorited}
            onToggle={onToggleFavorite}
            label={favorited ? t("pins.unfavourite") : t("pins.favourite")}
          />
        </TableCell>
      </MotionTableRow>
      {expanded && state === "review" && (
        <TableRow>
          <TableCell colSpan={onToggle ? 6 : 5}>
            <FixItem context={context} id={item.id!} />
          </TableCell>
        </TableRow>
      )}
    </>
  );
}

function ItemCard({
  context,
  item,
  selected,
  active,
  onToggle,
  onOpen,
  favorited,
  onToggleFavorite,
}: RowProps) {
  const t = useTranslations("knowledge");
  const state = useStateForItem(context, item);
  const [expanded, expand] = React.useState(false);

  return (
    <>
      <div
        className={cn(
          "flex items-center gap-3 border-b py-3 transition-colors",
          active ? "border-primary bg-accent/30" : "hover:bg-accent/40",
        )}
      >
        {onToggle && (
          <Checkbox
            checked={selected}
            onCheckedChange={(v) => onToggle(v === true)}
            aria-label={t("workspace.items.selectRow")}
            className="mt-1"
          />
        )}
        <Format context={context} item={item} />
        <button
          type="button"
          onClick={onOpen}
          className="flex min-w-0 flex-1 flex-col gap-1 text-left"
        >
          <span className="truncate text-sm font-medium">
            {item.name ?? item.external_id ?? t("workspace.items.untitled")}
          </span>
          <span className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            {item.updatedAt && <RelativeTime date={item.updatedAt} />}
            <Status state={state} />
          </span>
        </button>
        {state === "review" && (
          <button
            aria-expanded={expanded}
            type="button"
            className="p-2"
            onClick={() => expand(!expanded)}
            aria-label={t("workspace.items.columns.embeddings")}
          >
            <ChevronRight className="size-4" />
          </button>
        )}
        <FavoriteToggle
          pressed={favorited}
          onToggle={onToggleFavorite}
          label={favorited ? t("pins.unfavourite") : t("pins.favourite")}
          className="-mt-1"
        />
      </div>
      {expanded && state === "review" && (
        <FixItem context={context} id={item.id!} />
      )}
    </>
  );
}
