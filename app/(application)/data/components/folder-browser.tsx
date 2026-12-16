"use client";
import * as React from "react";
import { useTranslations } from "next-intl";
import {
  ChevronRight,
  Folder,
  FolderInput,
  FolderOpen,
  MoreHorizontal,
  Pencil,
  FolderPlus,
  CornerLeftUp,
} from "@/components/icons";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { ContextIcon } from "@/components/primitives/context-icon/context-icon";
import {
  canFile,
  folderLocation,
  folderTrail,
  type Folder as FolderData,
  type FolderEntry,
} from "@/lib/knowledge/folders";
import { cn } from "@/lib/utils";

type Destination = string | null;
export function useFolderLocation(onNavigate: () => void) {
  const [id, setId] = React.useState<Destination>(null);
  React.useEffect(() => {
    function read() {
      setId(new URLSearchParams(location.search).get("folder"));
      onNavigate();
    }
    read();
    window.addEventListener("popstate", read);
    return () => window.removeEventListener("popstate", read);
  }, [onNavigate]);
  return {
    id,
    open: (next: Destination) => {
      if (next !== id) history.pushState(null, "", folderLocation(next));
      setId(next);
      onNavigate();
    },
  };
}

interface Filing {
  folders: FolderData[];
  move: (item: FolderEntry, target: Destination) => void;
}
interface DragState extends Filing {
  item: FolderEntry | null;
  start: (item: FolderEntry | null) => void;
}
const Drag = React.createContext<DragState | null>(null);
export function FilingProvider({
  folders,
  move,
  enabled,
  children,
}: Filing & { enabled: boolean; children: React.ReactNode }) {
  const [item, start] = React.useState<FolderEntry | null>(null);
  return (
    <Drag.Provider value={enabled ? { folders, move, item, start } : null}>
      {children}
    </Drag.Provider>
  );
}

/** Keep destinations in reach when dragging a row from below the fold. */
export function FolderTargets({ children }: { children: React.ReactNode }) {
  const active = React.useContext(Drag)?.item?.type === "base";
  const anchor = React.useRef<HTMLDivElement>(null);
  const panel = React.useRef<HTMLDivElement>(null);
  React.useLayoutEffect(() => {
    const origin = anchor.current;
    const targets = panel.current;
    if (!active || !origin || !targets) return;
    // The app shell has an overflow container even when the document owns
    // scrolling, so CSS sticky alone can leave targets above the viewport.
    const followScroll = () => {
      const offset = Math.max(0, 64 - origin.getBoundingClientRect().top);
      targets.style.transform = `translateY(${offset}px)`;
    };
    followScroll();
    window.addEventListener("scroll", followScroll, true);
    window.addEventListener("resize", followScroll);
    return () => {
      targets.style.transform = "";
      window.removeEventListener("scroll", followScroll, true);
      window.removeEventListener("resize", followScroll);
    };
  }, [active]);
  return (
    <div ref={anchor}>
      <div
        ref={panel}
        className={cn(
          "flex flex-col gap-4",
          active &&
            "relative z-30 -m-2 max-h-[50dvh] overflow-y-auto rounded-lg bg-background p-2 shadow-lg",
        )}
      >
        {children}
      </div>
    </div>
  );
}

// Only a drag originating in this library can move a record. External URLs
// and files never supply an id, even if they have the same data type.
export function useLibraryDrag(entry: FolderEntry, name: string) {
  const state = React.useContext(Drag);
  if (!state) return {};
  return {
    draggable: true,
    onDragStart: (e: React.DragEvent) => {
      e.dataTransfer.effectAllowed = "move";
      e.dataTransfer.clearData();
      e.dataTransfer.setData("application/x-exulu-knowledge", entry.id);
      // The row link is transparent and a pinned cover is much larger than
      // the drop target. Give both the same compact, named drag image.
      if (e.dataTransfer.setDragImage) {
        const preview = document.createElement("div");
        preview.textContent = name;
        preview.className =
          "pointer-events-none fixed left-0 top-0 z-50 max-w-xs truncate rounded-lg bg-primary px-3 py-2 text-sm font-medium text-primary-foreground shadow-lg";
        document.body.appendChild(preview);
        e.dataTransfer.setDragImage(preview, 16, 18);
        requestAnimationFrame(() => preview.remove());
      }
      state.start(entry);
    },
    onDragEnd: () => state.start(null),
  };
}

export function DestinationButton({
  folderId,
  fillTarget,
  className,
  children,
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  folderId: Destination;
  fillTarget?: boolean;
}) {
  const state = React.useContext(Drag);
  const [over, setOver] = React.useState(false);
  const allowed = !!state?.item && canFile(state.folders, state.item, folderId);
  React.useEffect(() => {
    if (!allowed) setOver(false);
  }, [allowed]);
  // A fast drag can reach a tile and be released before its first dragover.
  const accept = (event: React.DragEvent<HTMLButtonElement>) => {
    if (!allowed) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    setOver(true);
  };
  return (
    <button
      type="button"
      {...rest}
      className={cn(
        className,
        // The entire card/header, including its action menu, accepts drops.
        allowed &&
          fillTarget &&
          "after:absolute after:inset-0 after:z-10 after:rounded-[inherit] after:outline after:outline-1 after:outline-dashed after:outline-primary/60",
        allowed &&
          !fillTarget &&
          "outline outline-1 outline-dashed outline-primary/60",
        allowed &&
          over &&
          (fillTarget
            ? "after:bg-primary/15 after:ring-2 after:ring-primary"
            : "bg-primary/15 ring-2 ring-primary"),
      )}
      onDragEnter={accept}
      onDragOver={accept}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null))
          setOver(false);
      }}
      onDrop={(e) => {
        if (!allowed || !state?.item) return;
        e.preventDefault();
        setOver(false);
        state.move(state.item, folderId);
        state.start(null);
      }}
    >
      {children}
    </button>
  );
}

type Open = (id: Destination) => void;
export function FolderBreadcrumbs({
  trail,
  open,
}: {
  trail: FolderData[];
  open: Open;
}) {
  const t = useTranslations("knowledge.library.folders");
  return (
    <nav
      aria-label={t("location")}
      className="flex min-w-0 flex-wrap items-center gap-1 text-sm"
    >
      <DestinationButton
        folderId={null}
        onClick={() => open(null)}
        className="inline-flex items-center gap-1.5 rounded-md px-2 py-2 text-muted-foreground hover:bg-muted hover:text-primary"
      >
        <CornerLeftUp className="size-4" />
        {t("root")}
      </DestinationButton>
      {trail.map((f, i) => (
        <React.Fragment key={f.id}>
          <ChevronRight className="size-3 shrink-0 text-muted-foreground" />
          {i === trail.length - 1 ? (
            <span
              aria-current="page"
              className="max-w-full break-words px-2 font-semibold"
            >
              {f.name}
            </span>
          ) : (
            <DestinationButton
              folderId={f.id}
              onClick={() => open(f.id)}
              className="max-w-full truncate rounded-md px-2 py-2 text-muted-foreground hover:bg-muted hover:text-primary"
            >
              {f.name}
            </DestinationButton>
          )}
        </React.Fragment>
      ))}
    </nav>
  );
}

type FolderActions = {
  open: Open;
  edit?: (folder: FolderData) => void;
  create?: (id: string) => void;
};
function Tile({
  folder,
  count,
  preview,
  subfolders,
  open,
  edit,
  create,
  onMove,
}: {
  folder: FolderData;
  count: number;
  preview: React.ReactNode;
  subfolders: number;
  onMove: () => void;
} & FolderActions) {
  const t = useTranslations("knowledge.library.folders");
  const drag = useLibraryDrag({ type: "folder", id: folder.id }, folder.name);
  return (
    <div className="group relative min-w-0 rounded-xl border bg-card transition-colors hover:border-primary/40 hover:bg-accent/40">
      <DestinationButton
        folderId={folder.id}
        fillTarget
        {...drag}
        onClick={() => open(folder.id)}
        title={folder.description || folder.name}
        aria-label={t("open", { name: folder.name })}
        className={cn(
          "flex w-full min-w-0 items-center gap-3 rounded-xl p-3 text-left focus-visible:ring-2 focus-visible:ring-ring",
          edit && "pr-12 cursor-grab active:cursor-grabbing",
        )}
      >
        <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-primary/[.07] text-primary">
          {folder.icon ? (
            <ContextIcon name={folder.icon} className="size-6" />
          ) : (
            <Folder className="size-5 text-primary dark:text-violet-300" />
          )}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium">
            {folder.name}
          </span>
          <span className="block truncate text-xs text-muted-foreground">
            {[
              subfolders ? t("foldersCount", { count: subfolders }) : "",
              count || !subfolders ? t("baseCount", { count }) : "",
            ]
              .filter(Boolean)
              .join(" · ")}
          </span>
        </span>
        {!edit && <ChevronRight className="size-4 text-muted-foreground" />}
      </DestinationButton>
      {preview}
      {edit && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className="absolute right-1 top-3 grid size-10 place-items-center rounded-lg text-muted-foreground hover:bg-muted"
              aria-label={t("actions", { name: folder.name })}
            >
              <MoreHorizontal className="size-4" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => create?.(folder.id)}>
              <FolderPlus className="mr-2 size-4" />
              {t("subfolder")}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => edit(folder)}>
              <Pencil className="mr-2 size-4" />
              {t("edit")}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={onMove}>
              <FolderInput className="mr-2 size-4" />
              {t("moveTo")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </div>
  );
}

export function FolderGrid({
  folders,
  visible,
  content,
  move,
  ...actions
}: Filing &
  FolderActions & {
    visible: FolderData[];
    content: (folder: FolderData) => {
      count: number;
      preview: React.ReactNode;
    };
  }) {
  const [moving, setMoving] = React.useState<FolderData>();
  const t = useTranslations("knowledge.library.folders");
  const entry: FolderEntry | null = moving
    ? { type: "folder", id: moving.id }
    : null;
  const options = entry
    ? [null, ...folders.map((f) => f.id)].filter((id) =>
        canFile(folders, entry, id),
      )
    : [];
  return (
    <>
      <div className="grid min-w-0 grid-cols-1 items-start gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {visible.map((folder) => (
          <Tile
            key={folder.id}
            folder={folder}
            {...content(folder)}
            subfolders={folders.filter((f) => f.parent_id === folder.id).length}
            {...actions}
            onMove={() => setMoving(folder)}
          />
        ))}
      </div>
      <Dialog
        open={!!moving}
        onOpenChange={(v) => {
          if (!v) setMoving(undefined);
        }}
      >
        <DialogContent>
          <DialogTitle>
            {t("moveTitle", { name: moving?.name ?? "" })}
          </DialogTitle>
          <DialogDescription>{t("destination")}</DialogDescription>
          <div className="max-h-[50dvh] space-y-1 overflow-y-auto">
            {!options.length && (
              <p className="text-sm text-muted-foreground">{t("noTargets")}</p>
            )}
            {options.map((id) => (
              <button
                type="button"
                key={id ?? "root"}
                className="flex min-h-11 w-full items-center gap-3 rounded-md px-3 text-left text-sm hover:bg-muted"
                onClick={() => {
                  if (entry) move(entry, id);
                  setMoving(undefined);
                }}
              >
                <FolderOpen className="size-4 shrink-0 text-primary" />
                <span className="break-words">
                  {id
                    ? folderTrail(folders, id)
                        .map((f) => f.name)
                        .join(" / ")
                    : t("root")}
                </span>
              </button>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
