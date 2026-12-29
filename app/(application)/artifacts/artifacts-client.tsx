"use client";

/**
 * /artifacts — the Artifacts page: every shared artifact the viewer may
 * open, as a library that stays manageable at a couple of hundred entries.
 *
 * This file is the composition only. What it wires together:
 *  - hooks.ts — the list (GET /shared-artifacts/overview, with the GraphQL
 *    list as the fallback for a backend without it) and the favourites;
 *  - use-artifact-view.ts / artifact-view.ts — scope chips (All, Favorites,
 *    Mine, Shared with me, Archive), type chips, tag filter, search, grouping
 *    and sorting, all client-side; grouping, sort and collapsed sections are
 *    remembered per browser;
 *  - components/artifact-table.tsx — the table: sections, sortable headers,
 *    selection, one-line rows that open on click, the row detail;
 *  - components/sort-menu.tsx — every sort key, also those without a column;
 *  - components/bulk-actions.tsx — the selection bar and its dialogs;
 *  - the dialogs of a single artifact: new, edit details, replace file,
 *    versions, move to collection, sharing, delete.
 *
 * Opening navigates to the in-shell viewer under /artifacts/open/<name>; the
 * published /artifacts/<name> links stay as they are for people outside the
 * IMP.
 *
 * Favourites: while nothing narrows the list, the starred artifacts come
 * first as preview cards (components/favourite-cards.tsx) in star order; the
 * table below still lists everything under an "All artifacts" heading.
 *
 * `legacy` (the backend has no /overview): the page shows what it showed
 * before the library — no archive, versions, usage columns, tags or
 * collections — rather than controls that would fail.
 */

import { LayoutGrid, Plus, Search, Tag, X } from "@/components/icons";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";

import { UserContext } from "@/app/(application)/authenticated";
import { EmptyState } from "@/components/primitives/empty-state";
import { PageHeader } from "@/components/primitives/page-header";
import { PageShell } from "@/components/primitives/page-shell";
import { PageToolLinks } from "@/components/shell/page-tool-links";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

import { collectionNames, GROUP_BYS, tagNames, type GroupBy, type Scope, type TypeChip, type ViewLabels } from "./artifact-view";
import type { BulkResult } from "./bulk";
import { setArchived } from "./bulk-ops";
import type { ArtifactRowActions } from "./components/artifact-row";
import { ArtifactTable } from "./components/artifact-table";
import { ArtifactBulkActions, MoveToCollectionDialog, toastBulkResult, type BulkOperation } from "./components/bulk-actions";
import { CreateArtifactDialog } from "./components/create-dialog";
import { DeleteArtifactDialog } from "./components/delete-dialog";
import { DetailsDialog } from "./components/details-dialog";
import { FavouriteArtifactCards } from "./components/favourite-cards";
import { ReplaceFileDialog } from "./components/replace-file-dialog";
import { AgentLinksDialog } from "./components/agent-links-dialog";
import { SharingDialog } from "./components/sharing-dialog";
import { ArtifactSortMenu } from "./components/sort-menu";
import { VersionsDialog } from "./components/versions-dialog";
import { orderFavouriteArtifacts } from "./favourites";
import { useFavoriteArtifacts, useSharedArtifacts, type ArtifactListItem } from "./hooks";
import { useArtifactView } from "./use-artifact-view";

type DialogKind = "edit" | "replace" | "versions" | "move" | "sharing" | "agents" | "delete";
type DialogState = { kind: DialogKind; name: string; file?: File } | null;

const SCOPE_LABEL = { all: "filterAll", favorites: "filterFavorites", mine: "filterMine", shared: "filterShared", archive: "filterArchive" } as const;
const TYPE_LABEL = {
  app: "typeApp",
  template: "typeTemplate",
  document: "typeDocument",
  sheet: "typeSheet",
  slides: "typeSlides",
  pdf: "typePdf",
  image: "typeImage",
  other: "typeOther",
} as const satisfies Record<TypeChip, string>;
const GROUP_LABEL = { collection: "groupCollection", type: "groupType", owner: "groupOwner", none: "groupNone" } as const satisfies Record<GroupBy, string>;

const NO_SELECTION: ReadonlySet<string> = new Set();

export function ArtifactsClient() {
  const t = useTranslations("artifacts");
  const user = React.useContext(UserContext)?.user;
  const { items, loading, error, refetch, legacy } = useSharedArtifacts();
  const { favoriteNames, isFavorite, toggle, replaceFavorite, canFavorite } = useFavoriteArtifacts();
  const [dialog, setDialog] = React.useState<DialogState>(null);
  const [createOpen, setCreateOpen] = React.useState(false);
  const [selected, setSelected] = React.useState<ReadonlySet<string>>(NO_SELECTION);
  // One "now" per mount, so the 90-day rule cannot flip between two renders.
  const [now] = React.useState(() => new Date());

  const labels = React.useMemo<ViewLabels>(
    () => ({
      you: t("you"),
      // Without the overview nobody's name is known: the old "Shared" label.
      unknownOwner: legacy ? t("shared") : t("ownerUnknown"),
      ungrouped: t("ungrouped"),
      type: (chip) => t(TYPE_LABEL[chip]),
      kind: (item) => t(item.type.labelKey),
    }),
    [t, legacy],
  );
  const view = useArtifactView(items, isFavorite, labels);
  const collections = React.useMemo(() => collectionNames(items), [items]);
  const tags = React.useMemo(() => tagNames(items), [items]);

  // The selection only ever means rows that are in view: filtering a row
  // away takes it out of what a bulk action touches.
  const selectedItems = React.useMemo(() => view.rows.filter((item) => selected.has(item.name)), [view.rows, selected]);

  // Starred artifacts as cards, only while nothing narrows the list — a
  // search or a filter means the user is looking for something specific.
  const favouriteCards = React.useMemo(
    () => (view.unfiltered ? orderFavouriteArtifacts(favoriteNames, items.filter((item) => !item.archived)) : []),
    [view.unfiltered, favoriteNames, items],
  );

  const dialogItem = (kind: DialogKind): ArtifactListItem | null =>
    dialog?.kind === kind ? (items.find((item) => item.name === dialog.name) ?? null) : null;
  const closeDialog = (next: boolean) => {
    if (!next) setDialog(null);
  };

  const setTag = view.setTag;
  const activeTag = view.tag;
  const actions = React.useMemo<ArtifactRowActions>(() => {
    const open = (kind: DialogKind) => (item: ArtifactListItem) => setDialog({ kind, name: item.name });
    return {
      onOpenInNewTab: (item) => window.open(item.shareUrl, "_blank", "noopener,noreferrer"),
      onCopyLink: async (item) => {
        try {
          await navigator.clipboard.writeText(`${window.location.origin}${item.shareUrl}`);
          toast.success(t("linkCopied"));
        } catch {
          // the clipboard is unavailable in some embedded contexts; the link is visible in the row detail
        }
      },
      onDownload: (item) => window.open(`${item.shareUrl}/content`, "_blank", "noopener,noreferrer"),
      onEdit: open("edit"),
      onReplace: (item, file) => setDialog({ kind: "replace", name: item.name, file }),
      onVersions: open("versions"),
      onMove: open("move"),
      onArchive: async (item) => {
        const result = await setArchived([item], !item.archived);
        toastBulkResult(t, result, item.archived ? t("unarchived", { name: item.displayTitle }) : t("archived", { name: item.displayTitle }));
        void refetch();
      },
      onSharing: open("sharing"),
      onAgents: open("agents"),
      onDelete: open("delete"),
      onTagClick: (tag) => setTag(activeTag === tag ? null : tag),
      onDropRejected: () => toast.error(t("dropOneFile")),
    };
  }, [t, refetch, setTag, activeTag]);

  const onBulkDone = (operation: BulkOperation, result: BulkResult) => {
    if (operation === "delete") {
      // One after the other: each write starts from the list the last one left.
      void (async () => {
        for (const name of result.changed) await replaceFavorite(name, null);
      })();
    }
    setSelected(NO_SELECTION);
    void refetch();
  };

  const scopes: Scope[] = legacy ? ["all", "favorites", "mine", "shared"] : ["all", "favorites", "mine", "shared", "archive"];
  const groupOptions = legacy ? GROUP_BYS.filter((option) => option !== "collection") : GROUP_BYS;
  const groupValue: GroupBy = legacy && view.groupBy === "collection" ? "none" : view.groupBy;
  const archiveEmpty = view.scope === "archive" && view.total === 0;

  return (
    <PageShell className="max-w-[96rem]">
      <PageHeader
        title={t("title")}
        description={t("description")}
        meta={items.length > 0 ? <span className="text-sm text-muted-foreground">{t("countOf", { shown: view.rows.length, total: view.total })}</span> : undefined}
        action={
          <div className="flex flex-col gap-2 sm:items-end lg:flex-row lg:items-center">
            <PageToolLinks parent="artifacts" user={user} />
            <Button type="button" onClick={() => setCreateOpen(true)}>
              <Plus aria-hidden="true" className="mr-2 size-4" />
              {t("newArtifact")}
            </Button>
          </div>
        }
      />

      <div className="flex flex-col gap-3">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div role="group" aria-label={t("filterScopeLabel")} className="-m-1 flex gap-2 overflow-x-auto p-1 md:flex-wrap md:overflow-visible">
            {scopes.map((scope) => (
              <Button key={scope} type="button" size="sm" className="shrink-0" variant={view.scope === scope ? "default" : "outline"} onClick={() => view.setScope(scope)} aria-pressed={view.scope === scope}>
                {t(SCOPE_LABEL[scope])}
              </Button>
            ))}
          </div>
          <div className="relative md:w-80">
            <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={view.search} onChange={(e) => view.setSearch(e.target.value)} placeholder={t("searchPlaceholder")} className="pl-9" aria-label={t("searchPlaceholder")} />
          </div>
        </div>

        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div role="group" aria-label={t("filterTypeLabel")} className="-m-1 flex min-w-0 gap-1.5 overflow-x-auto p-1 md:flex-wrap md:overflow-visible">
            {(view.typeChips.length > 1 || view.types.length > 0 ? view.typeChips : []).map((chip) => {
              const pressed = view.types.includes(chip);
              return (
                <Button
                  key={chip}
                  type="button"
                  size="sm"
                  variant={pressed ? "secondary" : "ghost"}
                  aria-pressed={pressed}
                  onClick={() => view.toggleType(chip)}
                  className={cn("h-8 shrink-0 rounded-full border px-3 text-xs max-md:h-10", pressed ? "border-primary/40" : "text-muted-foreground")}
                >
                  {t(TYPE_LABEL[chip])}
                </Button>
              );
            })}
            {view.tag !== null ? (
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => view.setTag(null)}
                aria-label={t("clearTagFilter", { tag: view.tag })}
                className="h-8 shrink-0 gap-1 rounded-full border border-primary/40 px-3 text-xs max-md:h-10"
              >
                <Tag aria-hidden="true" className="size-3" />
                <span className="max-w-40 truncate">{view.tag}</span>
                <X aria-hidden="true" className="size-3" />
              </Button>
            ) : null}
          </div>
          {/* Sort and group-by may wrap under each other when the content area
              is narrow (a tablet, or a small window beside the open sidebar);
              the group-by label never leaves its select. */}
          <div className="flex min-w-0 flex-wrap items-center gap-2 md:justify-end">
            <ArtifactSortMenu sort={view.sort} onSort={view.toggleSort} legacy={legacy} />
            <div className="flex items-center gap-2 max-md:min-w-56 max-md:flex-1 md:min-w-0">
              <span id="artifact-group-by" className="shrink-0 text-sm text-muted-foreground">
                {t("groupBy")}
              </span>
              <Select value={groupValue} onValueChange={(value) => view.setGroupBy(value as GroupBy)}>
                <SelectTrigger aria-labelledby="artifact-group-by" className="h-9 w-full min-w-0 md:w-44">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {groupOptions.map((option) => (
                    <SelectItem key={option} value={option}>
                      {t(GROUP_LABEL[option])}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </div>
      </div>

      {error ? (
        <EmptyState icon={LayoutGrid} title={t("errorTitle")} description={error.message} action={{ label: t("retry"), onClick: () => void refetch() }} />
      ) : loading ? (
        <div className="space-y-2" aria-busy="true">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-12 w-full" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <EmptyState icon={LayoutGrid} title={t("emptyTitle")} description={t("emptyDescription")} />
      ) : archiveEmpty ? (
        <EmptyState icon={LayoutGrid} title={t("archiveEmptyTitle")} description={t("archiveEmptyDescription")} />
      ) : view.rows.length === 0 ? (
        <EmptyState icon={Search} title={t("emptyFilteredTitle")} description={t("emptyFilteredDescription")} />
      ) : (
        <div className="flex flex-col gap-6">
          <FavouriteArtifactCards items={favouriteCards} canFavorite={canFavorite} onUnfavorite={(name) => void toggle(name)} />
          <div className="flex flex-col gap-3">
            {favouriteCards.length > 0 ? <h2 className="text-sm font-medium text-muted-foreground">{t("allArtifacts")}</h2> : null}
            {view.scope === "archive" ? <p className="text-sm text-muted-foreground">{t("archiveHint")}</p> : null}
            <ArtifactBulkActions
              selected={selectedItems}
              onClear={() => setSelected(NO_SELECTION)}
              onDone={onBulkDone}
              archiveView={view.scope === "archive"}
              legacy={legacy}
              collections={collections}
              tags={tags}
            />
            <ArtifactTable
              sections={view.sections}
              collapsed={view.collapsed}
              onToggleSection={view.toggleCollapsed}
              sort={view.sort}
              onSort={view.toggleSort}
              labels={labels}
              legacy={legacy}
              now={now}
              activeTag={view.tag}
              canFavorite={canFavorite}
              isFavorite={isFavorite}
              onToggleFavorite={(name) => void toggle(name)}
              selected={selected}
              onSelect={(name, checked) =>
                setSelected((current) => {
                  const next = new Set(current);
                  if (checked) next.add(name);
                  else next.delete(name);
                  return next;
                })
              }
              onSelectAll={(checked) => setSelected(checked ? new Set(view.rows.map((item) => item.name)) : NO_SELECTION)}
              actions={actions}
            />
          </div>
        </div>
      )}

      <CreateArtifactDialog open={createOpen} onOpenChange={setCreateOpen} onCreated={() => void refetch()} collections={collections} tags={tags} legacy={legacy} />
      <DetailsDialog
        item={dialogItem("edit")}
        onOpenChange={closeDialog}
        collections={collections}
        tags={tags}
        legacy={legacy}
        onSaved={(name, renamedTo) => {
          if (renamedTo) void replaceFavorite(name, renamedTo);
          void refetch();
        }}
      />
      <ReplaceFileDialog item={dialogItem("replace")} initialFile={dialog?.kind === "replace" ? (dialog.file ?? null) : null} onOpenChange={closeDialog} onReplaced={() => void refetch()} />
      <VersionsDialog item={dialogItem("versions")} onOpenChange={closeDialog} onRestored={() => void refetch()} />
      <MoveToCollectionDialog
        items={dialog?.kind === "move" ? items.filter((item) => item.name === dialog.name) : null}
        collections={collections}
        onOpenChange={closeDialog}
        onDone={(result) => {
          toastBulkResult(t, result, t("moved"));
          void refetch();
        }}
      />
      {dialog?.kind === "agents" && (
        <AgentLinksDialog key={dialog.name} name={dialog.name} title={dialogItem("agents")?.displayTitle ?? dialog.name}
          onClose={() => setDialog(null)} onSaved={() => void refetch()} />
      )}
      <SharingDialog name={dialog?.kind === "sharing" ? dialog.name : null} onOpenChange={closeDialog} onSaved={() => void refetch()} />
      <DeleteArtifactDialog
        name={dialog?.kind === "delete" ? dialog.name : null}
        onOpenChange={closeDialog}
        onDeleted={(name) => {
          void replaceFavorite(name, null);
          void refetch();
        }}
      />
    </PageShell>
  );
}
