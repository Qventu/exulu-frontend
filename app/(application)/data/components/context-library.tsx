"use client";

/** The shelf and folder groups share one list of visible bases, status counts and connected agents. */

import { isDemoMode } from "@/lib/demo/flag";
import { KNOWLEDGE_LIBRARY } from "@/lib/demo/overlays";
import {
  CircleAlert,
  FolderCog as Folders,
  FolderPlus,
  LayoutList as ListTree,
  Search,
  Filter as ListFilter,
  ArrowDown,
} from "@/components/icons";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";

import { Shelf, PinContext, useBasePins, FolderPreview } from "./books";
import { PageShell } from "@/components/primitives/page-shell";
import { Toolbar } from "@/components/primitives/toolbar";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  groupContexts,
  folderTrail,
  canFile,
  type Folder,
  type FolderEntry,
  readCollapsed,
  writeCollapsed,
} from "@/lib/knowledge/folders";

import { UserContext } from "@/app/(application)/authenticated";

import {
  useContextFolders,
  useContextIcons,
  useContextLibrary,
} from "../hooks";
import { ContextItemFavourites } from "./context-item-favourites";
import {
  DestinationButton,
  FilingProvider,
  FolderBreadcrumbs,
  FolderGrid,
  FolderTargets,
  useFolderLocation,
} from "./folder-browser";
import { FolderSection } from "./folder-section";
import { KnowledgeBaseAction } from "./knowledge-base-action";
import { LibraryEmpty } from "./library-empty";
import { LibraryRow } from "./library-row";
import { ManageFoldersDialog } from "./manage-folders-dialog";

/**
 * Collapse key for the Ungrouped section — it has no folder id, and a real
 * folder id (a uuid) can never collide with it.
 */
const UNGROUPED_COLLAPSE_KEY = "ungrouped";

export function ContextLibrary() {
  const t = useTranslations("knowledge");
  const tCommon = useTranslations("common");

  const [search, setSearch] = React.useState("");
  const { rows: all, loading, error } = useContextLibrary({ search: "" });
  const studio = useTranslations("knowledge.studio");
  const pins = useBasePins();
  const [filter, setFilter] = React.useState("all");
  const matches = React.useMemo(
    () =>
      all.filter(
        (r) =>
          (filter === "all" ||
            (filter === "code"
              ? r.managed === false
              : filter === "manual"
                ? r.managed
                : r.state === filter)) &&
          [
            r.name,
            r.slug,
            r.description,
            ...(r.agents ?? []).map((a) => a.name),
          ]
            .join(" ")
            .toLowerCase()
            .includes(search.trim().toLowerCase()),
      ),
    [all, search, filter],
  );

  // Item shortcuts stay put as the list below is filtered.
  const contextNames = React.useMemo(
    () => Object.fromEntries(all.map((row) => [row.id, row.name])),
    [all],
  );

  // Shared, admin-managed glyphs (platform_configurations). All users see the
  // icons; only super admins get the picker affordance.
  const { icons, setIcon } = useContextIcons();
  const userCtx = React.useContext(UserContext);
  // Icons and folders are both platform-wide, admin-managed organisation:
  // everyone sees them, super admins change them.
  const isSuperAdmin = userCtx?.user?.super_admin === true;

  const handleSetIcon = React.useCallback(
    async (contextId: string, name: string | null) => {
      try {
        await setIcon(contextId, name);
      } catch {
        toast.error(t("library.iconPicker.saveError"));
      }
    },
    [setIcon, t],
  );

  // Admin-managed folders (see lib/knowledge/folders.ts for the grouping).
  const {
    folders,
    supported: foldersSupported,
    loading: foldersLoading,
    error: foldersError,
    createFolder,
    updateFolder,
    deleteFolder,
    moveContext,
  } = useContextFolders();
  const [dialog, setDialog] = React.useState<{
    folder?: Folder;
    parentId: string | null;
  } | null>(null);
  const [listView, setListView] = React.useState(false);
  const reset = React.useCallback(() => {
    setSearch("");
    setFilter("all");
    setListView(false);
  }, []);
  const location = useFolderLocation(reset);
  const current = foldersSupported
    ? folders.find((f) => f.id === location.id)
    : undefined;
  const trail = folderTrail(folders, current?.id ?? null);
  const ft = useTranslations("knowledge.library.folders");

  // Only a super admin can act on a folder failure, and only they would know
  // what it means — everyone else just gets the flat list. Keyed on the error
  // identity so a re-render (typing in the search box) cannot re-toast.
  const toastedFoldersError = React.useRef<unknown>(null);
  React.useEffect(() => {
    if (!isSuperAdmin || !foldersError) return;
    if (toastedFoldersError.current === foldersError) return;
    toastedFoldersError.current = foldersError;
    toast.error(t("library.folders.loadError"));
  }, [foldersError, isSuperAdmin, t]);

  const [collapsed, setCollapsed] = React.useState<Set<string>>(
    () => new Set(),
  );

  // Read the stored collapse state after mount (SSR-safe: the server renders
  // every section expanded and the preference applies on hydration — the
  // pattern the chat history rail uses).
  React.useEffect(() => {
    const stored = readCollapsed(window.localStorage);
    if (stored.size > 0) setCollapsed(stored);
  }, []);

  const toggleSection = React.useCallback((folderId: string | null) => {
    setCollapsed((previous) => {
      const next = new Set(previous);
      const key = folderId ?? UNGROUPED_COLLAPSE_KEY;
      if (next.has(key)) next.delete(key);
      else next.add(key);
      // Persisting here (rather than in an effect) keeps the write to the one
      // place the state actually changes.
      writeCollapsed(window.localStorage, next);
      return next;
    });
  }, []);

  const canManageFolders = isSuperAdmin && foldersSupported && !foldersError;
  const hasFolders = foldersSupported && folders.length > 0;
  // Share the destination labels across every row, including search results.
  const rowFolders = React.useMemo(
    () =>
      canManageFolders && hasFolders
        ? folders.map((folder) => ({
            ...folder,
            name: folderTrail(folders, folder.id)
              .map((part) => part.name)
              .join(" / "),
          }))
        : undefined,
    [canManageFolders, hasFolders, folders],
  );
  const move = async (entry: FolderEntry, target: string | null) => {
    if (!canManageFolders || !canFile(folders, entry, target)) return;
    try {
      if (entry.type === "folder")
        await updateFolder(entry.id, { parent_id: target });
      else await moveContext(entry.id, target);
      toast.success(
        ft("moved", {
          name: folders.find((f) => f.id === target)?.name ?? ft("root"),
        }),
      );
    } catch {
      toast.error(ft("moveError"));
    }
  };
  const handleMoveToFolder = (id: string, target: string | null) =>
    void move({ id, type: "base" }, target);
  const filtering = !!search.trim() || filter !== "all";
  const grouped = hasFolders && listView && !current && !filtering;
  const browse = hasFolders && !grouped && !filtering;
  const folderRows = React.useMemo(
    () =>
      new Map(
        groupContexts(all, folders, ft("ungrouped")).map(({ id, rows }) => [
          id,
          rows,
        ]),
      ),
    [all, folders, ft],
  );
  const rows = browse ? (folderRows.get(current?.id ?? null) ?? []) : matches;
  const children = folders.filter(
    (f) => (f.parent_id ?? null) === (current?.id ?? null),
  );
  // Search across all locations. Clearing the search restores the open folder.
  const cards = filtering
    ? folders.filter(
        (f) =>
          filter === "all" &&
          f.name.toLowerCase().includes(search.trim().toLowerCase()),
      )
    : children;
  // Keep the drop targets in place before a drag starts. Inserting a grid
  // above the results mid-drag can move the source and cancel the drag in WebKit.
  const destinations =
    filtering && canManageFolders && rows.length
      ? children.filter((folder) => !cards.includes(folder))
      : [];
  const showCards = hasFolders && !grouped && !error;
  const openNew = (parentId: string | null) => setDialog({ parentId });
  const noMatches = filtering && !rows.length && !(hasFolders && cards.length);
  // The list paints once, already grouped: while the folders query is still
  // in flight the skeleton stands in, because a flat list that rearranges
  // itself into sections a moment later reads as a bug. `foldersLoading` is
  // the first load only, so folder writes refetch without a flash.
  const showSkeleton =
    !error && (foldersLoading || (loading && rows.length === 0));

  // Each section carries where its first row sits in the whole list, so the
  // demo's row entrance keeps staggering across section boundaries.
  const sections = React.useMemo(() => {
    if (!grouped) return [];
    let startIndex = 0;
    return groupContexts(rows, folders, t("library.folders.ungrouped")).map(
      (section) => {
        const path = folderTrail(folders, section.id)
          .map((f) => f.name)
          .join(" / ");
        const entry = {
          section: path ? { ...section, name: path } : section,
          startIndex,
        };
        startIndex += section.rows.length;
        return entry;
      },
    );
  }, [grouped, rows, folders, t]);

  return (
    <PageShell variant="content">
      <FilingProvider folders={folders} move={move} enabled={!!rowFolders}>
        <PinContext.Provider value={pins}>
          <div className="flex flex-col gap-6 lg:gap-8">
            <div className="flex items-center justify-between gap-2">
              <h1 className="text-2xl font-semibold tracking-tight lg:text-[29px]">
                {t("library.title")}
              </h1>
              <KnowledgeBaseAction
                folderId={canManageFolders ? current?.id : undefined}
              />
            </div>
            {isDemoMode() && (
              <div>
                {KNOWLEDGE_LIBRARY.description} {KNOWLEDGE_LIBRARY.hint}
              </div>
            )}
            {!current && (
              <div className="flex flex-wrap items-start gap-x-[22px] gap-y-5 empty:hidden">
                {!showSkeleton &&
                  !error &&
                  all.some((r) => r.itemCount != null) && (
                    <Shelf rows={all} {...pins} />
                  )}
                <ContextItemFavourites contextNames={contextNames} />
              </div>
            )}
            <div className="flex flex-col gap-4">
              <FolderTargets>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  {current ? (
                    <FolderBreadcrumbs trail={trail} open={location.open} />
                  ) : (
                    <h2 className="flex items-center gap-2 text-base font-semibold tracking-tight lg:text-lg">
                      {browse ? ft("root") : studio("bases")}
                      <span className="rounded-md bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
                        {browse ? all.length : rows.length}
                      </span>
                    </h2>
                  )}
                  <div className="flex w-full min-w-0 items-center gap-2 lg:w-auto">
                    <Toolbar
                      className="min-w-0 flex-1 lg:w-64"
                      search={{
                        value: search,
                        onChange: setSearch,
                        placeholder: studio("find"),
                        debounceMs: 0,
                      }}
                    />
                    {canManageFolders && (
                      <Button
                        type="button"
                        aria-label={ft("newTitle")}
                        variant="outline"
                        className="gap-2 rounded-lg px-3"
                        onClick={() => openNew(current?.id ?? null)}
                      >
                        <FolderPlus className="size-4" />
                        <span className="hidden sm:inline">
                          {ft("newTitle")}
                        </span>
                      </Button>
                    )}
                    {hasFolders && !current && !filtering && (
                      <Button
                        variant="outline"
                        size="icon"
                        className="shrink-0 rounded-lg"
                        aria-label={ft(listView ? "browse" : "group")}
                        title={ft(listView ? "browse" : "group")}
                        onClick={() => setListView(!listView)}
                      >
                        {listView ? (
                          <Folders className="size-4" />
                        ) : (
                          <ListTree className="size-4" />
                        )}
                      </Button>
                    )}
                    <label className="relative flex h-10 shrink-0 items-center gap-2 rounded-lg border px-3 text-sm font-medium hover:bg-muted focus-within:ring-2 focus-within:ring-ring">
                      <ListFilter className="size-4" />
                      <span
                        className={
                          filter === "all" ? "hidden sm:inline" : "text-primary"
                        }
                      >
                        {studio(
                          filter === "all"
                            ? "filter"
                            : filter === "pending"
                              ? "filterPending"
                              : filter === "review"
                                ? "filterReview"
                                : filter,
                        )}
                      </span>
                      <select
                        value={filter}
                        aria-label={studio("filter")}
                        onChange={(e) => setFilter(e.target.value)}
                        className="absolute inset-0 w-full cursor-pointer opacity-0"
                      >
                        {[
                          "all",
                          "manual",
                          "code",
                          "ready",
                          "review",
                          "pending",
                          "records",
                          "empty",
                        ].map((k) => (
                          <option key={k} value={k}>
                            {studio(
                              k === "pending"
                                ? "filterPending"
                                : k === "review"
                                  ? "filterReview"
                                  : k,
                            )}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                </div>
                {current?.description && !filtering && (
                  <p className="text-sm text-muted-foreground">
                    {current.description}
                  </p>
                )}
                {showCards && !showSkeleton && cards.length > 0 && (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                      <h3 className="font-semibold">{studio("folders")}</h3>
                      {canManageFolders && (
                        <span className="hidden text-xs text-muted-foreground md:block">
                          {ft("dragHint")}
                        </span>
                      )}
                    </div>
                    <FolderGrid
                      visible={cards}
                      content={(folder) => {
                        const entries = folderRows.get(folder.id) ?? [];
                        return {
                          count: entries.length,
                          preview: (
                            <FolderPreview
                              rows={entries}
                              memberIds={folder.context_ids}
                              icons={icons}
                              open={() => location.open(folder.id)}
                            />
                          ),
                        };
                      }}
                      folders={folders}
                      open={location.open}
                      move={move}
                      edit={
                        canManageFolders
                          ? (folder) =>
                              setDialog({
                                folder,
                                parentId: folder.parent_id ?? null,
                              })
                          : undefined
                      }
                      create={canManageFolders ? openNew : undefined}
                    />
                  </div>
                )}
                {!showSkeleton && !error && destinations.length > 0 && (
                  <div className="flex max-h-28 flex-wrap items-center gap-2 overflow-y-auto p-1 text-sm">
                    <span className="mr-1 text-muted-foreground">
                      {ft("moveTo")}
                    </span>
                    {destinations.map((folder) => (
                      <DestinationButton
                        key={folder.id}
                        folderId={folder.id}
                        onClick={() => location.open(folder.id)}
                        aria-label={ft("open", { name: folder.name })}
                        className="inline-flex max-w-full items-center gap-2 rounded-md border bg-card px-3 py-1.5 hover:border-primary/40 hover:bg-accent/40"
                      >
                        <Folders className="size-4 shrink-0 text-primary" />
                        <span className="truncate">{folder.name}</span>
                      </DestinationButton>
                    ))}
                  </div>
                )}
              </FolderTargets>
              {browse &&
                !showSkeleton &&
                !error &&
                rows.length === 0 &&
                current &&
                !children.length && (
                  <div className="rounded-xl border border-dashed px-4 py-9 text-center text-sm text-muted-foreground">
                    <Folders className="mx-auto mb-2 size-7" />
                    {ft("emptySection")}
                    {canManageFolders && (
                      <p className="mt-1">{ft("emptyHint")}</p>
                    )}
                  </div>
                )}
              {error && (
                <Alert variant="destructive" role="alert">
                  <CircleAlert className="size-4" aria-hidden="true" />
                  <AlertTitle>{tCommon("error")}</AlertTitle>
                  <AlertDescription>
                    {error.message || tCommon("somethingWentWrong")}
                  </AlertDescription>
                </Alert>
              )}

              {showSkeleton && (
                <div className="rounded-md border">
                  <ul className="divide-y divide-border" aria-busy="true">
                    {Array.from({ length: 6 }).map((_, index) => (
                      <li
                        key={index}
                        className="flex items-center gap-3 px-3 py-4 md:gap-4 md:px-4"
                      >
                        <Skeleton className="size-9 shrink-0 rounded-md" />
                        <div className="min-w-0 flex-1 space-y-1.5">
                          <Skeleton className="h-4 w-48 max-w-full" />
                          <Skeleton className="hidden h-3 w-64 max-w-full md:block" />
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {!error && !showSkeleton && !hasFolders && all.length === 0 && (
                <LibraryEmpty />
              )}

              {!error && !showSkeleton && noMatches && all.length > 0 && (
                <div className="rounded-md border px-6 py-12 text-center">
                  <Search
                    className="mx-auto size-8 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <p className="mt-3 text-sm font-medium text-foreground">
                    {t("library.noMatches.title")}
                  </p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {t("library.noMatches.description")}
                  </p>
                </div>
              )}

              {!showSkeleton && (rows.length > 0 || grouped) && (
                <div data-demo-id="knowledge-contexts">
                  <div className="hidden grid-cols-[32%_10%_17%_20%_1fr] rounded-lg bg-muted/70 px-3 py-2.5 text-xs font-medium text-muted-foreground lg:grid">
                    <span>{studio("base")}</span>
                    <span>{studio("items")}</span>
                    <span>{studio("status")}</span>
                    <span>{studio("agents")}</span>
                    <span className="flex items-center gap-1">
                      {studio("updated")}
                      <ArrowDown className="size-3" />
                    </span>
                  </div>
                  {grouped ? (
                    <div className="divide-y divide-border">
                      {sections.map(({ section, startIndex }) => {
                        const key = section.id ?? UNGROUPED_COLLAPSE_KEY;
                        return (
                          <FolderSection
                            key={key}
                            section={section}
                            onOpen={location.open}
                            collapsed={collapsed.has(key)}
                            onToggle={toggleSection}
                            startIndex={startIndex}
                            icons={icons}
                            canEdit={isSuperAdmin}
                            onSetIcon={handleSetIcon}
                            folders={rowFolders}
                            onMoveToFolder={
                              rowFolders ? handleMoveToFolder : undefined
                            }
                          />
                        );
                      })}
                    </div>
                  ) : (
                    // Flat (searching, or no folders yet): no section headers, but
                    // the rows keep every affordance they have when grouped —
                    // filing a context you just searched for is the next click.
                    <ul className="divide-y divide-border">
                      {rows.map((row, index) => (
                        <LibraryRow
                          key={row.id}
                          index={index}
                          row={row}
                          icon={icons[row.id]}
                          canEdit={isSuperAdmin}
                          onSetIcon={handleSetIcon}
                          folders={rowFolders}
                          onMoveToFolder={
                            rowFolders ? handleMoveToFolder : undefined
                          }
                        />
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          </div>
        </PinContext.Provider>
      </FilingProvider>
      {canManageFolders && dialog && (
        <ManageFoldersDialog
          open
          onOpenChange={(v) => {
            if (!v) setDialog(null);
          }}
          folder={dialog.folder}
          location={[
            ft("root"),
            ...folderTrail(folders, dialog.parentId).map((f) => f.name),
          ].join(" / ")}
          onCreate={async (input) => {
            await createFolder({ ...input, parent_id: dialog.parentId });
            location.open(dialog.parentId);
          }}
          onUpdate={updateFolder}
          onDelete={deleteFolder}
        />
      )}
    </PageShell>
  );
}

// Provide a default export too — keeps parity with the other Phase-2
// client wrappers (agents-view, prompts-view) so the Suspense compose
// in page.tsx works with either named or default import shape.
export default ContextLibrary;
