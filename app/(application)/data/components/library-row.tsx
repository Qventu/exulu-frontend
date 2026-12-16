"use client";

/** A stretched link keeps the row navigable without nesting its pin and folder actions. */

import { motion, useReducedMotion } from "framer-motion";
import { FolderInput, GripVertical, Pin, MoreHorizontal as Ellipsis } from "@/components/icons";

import { isDemoMode } from "@/lib/demo/flag";
import { useTranslations } from "next-intl";
import Link from "next/link";
import * as React from "react";

import { ContextIcon } from "@/components/primitives/context-icon/context-icon";
import { ContextIconPicker } from "@/components/primitives/context-icon/context-icon-picker";
import { REVEAL_ON_HOVER_CLASSES } from "@/components/primitives/overflow-menu";
import { RelativeTime } from "@/components/primitives/relative-time";
import { AgentIcon, Book, coverFor, PinContext, Status } from "./books";

import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useLibraryDrag } from "./folder-browser";
import type { Folder } from "@/lib/knowledge/folders";
import { cn } from "@/lib/utils";

import type { ContextLibraryRow } from "../hooks";

export interface LibraryRowProps {
  row: ContextLibraryRow;
  /** Glyph name for this context (undefined → default fallback). */
  icon?: string;
  /** When true, the glyph tile is an interactive icon picker. */
  canEdit?: boolean;
  /** Persist (or clear, with `null`) this context's icon. */
  onSetIcon?: (contextId: string, name: string | null) => void;
  /** Position in the list, for the demo's staggered entrance. */
  index: number;
  /**
   * Move targets for the "Move to folder…" menu. Omitted (or without
   * `onMoveToFolder`, or for a non-admin) → no menu, exactly as before
   * folders existed.
   */
  folders?: Folder[];
  /** Move this context into a folder, or out of all of them with `null`. */
  onMoveToFolder?: (contextId: string, folderId: string | null) => void;
}

/** Radix needs a non-empty value, and `null` is Ungrouped's real id. */
const UNGROUPED_VALUE = "__ungrouped__";

export function LibraryRow({
  row,
  icon,
  canEdit,
  onSetIcon,
  index,
  folders,
  onMoveToFolder,
}: LibraryRowProps) {
  const t = useTranslations("knowledge");
  const reduceMotion = useReducedMotion();
  const demoEntrance = isDemoMode() && !reduceMotion;

  const studio = useTranslations("knowledge.studio");
  const drag = useLibraryDrag({ type: "base", id: row.id }, row.name);
  const prefs = React.useContext(PinContext);
  const pinned = !!prefs?.pins?.includes(row.id);
  const itemCountLabel =
    typeof row.itemCount === "number"
      ? t("library.row.itemCount", { count: row.itemCount })
      : null;

  // Glyph + (optional) health dot, shared by the picker and static variants.
  const tileInner = icon ? (
    <ContextIcon name={icon} className="size-7" />
  ) : (
    <Book cover={coverFor(row.id, row.cover)} />
  );
  const tileClassName =
    "relative flex shrink-0 items-center justify-center rounded-md";
  const tile =
    canEdit && onSetIcon ? (
      <ContextIconPicker
        value={icon ?? null}
        onSelect={(name) => onSetIcon(row.id, name)}
        align="start"
        labels={{
          title: t("library.iconPicker.title"),
          searchPlaceholder: t("library.iconPicker.searchPlaceholder"),
          reset: t("library.iconPicker.reset"),
          noResults: t("library.iconPicker.noResults"),
        }}
      >
        <button
          type="button"
          {...drag}
          aria-label={t("library.row.setIcon", { name: row.name })}
          className={`pointer-events-auto transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${tileClassName}`}
        >
          {tileInner}
        </button>
      </ContextIconPicker>
    ) : (
      <div className={tileClassName}>{tileInner}</div>
    );

  // "Move to folder…" — admins only, and only where the page knows the
  // folders. The current folder is read off the membership arrays (the first
  // one wins, as in `groupContexts`), so the menu also says where the context
  // sits today.
  const currentFolderId =
    folders?.find((folder) => folder.context_ids.includes(row.id))?.id ?? null;

  const moveMenu =
    canEdit && folders && onMoveToFolder ? (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          {/* The OverflowMenu primitive's trigger, down to its T7 reveal
              rule: always visible on touch, faded until row hover or focus
              on a mouse. `pointer-events-auto` lifts it out of the row's
              non-interactive content layer (see the stretched link above). */}
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={t("library.folders.moveRow", { name: row.name })}
            className={cn(
              "pointer-events-auto size-8 shrink-0 text-muted-foreground",
              REVEAL_ON_HOVER_CLASSES,
            )}
          >
            <FolderInput className="size-4" aria-hidden="true" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          className="max-h-[55dvh] w-72 max-w-[90vw] overflow-auto"
        >
          <DropdownMenuLabel>{t("library.folders.moveTo")}</DropdownMenuLabel>
          <DropdownMenuRadioGroup
            value={currentFolderId ?? UNGROUPED_VALUE}
            onValueChange={(value) =>
              onMoveToFolder(row.id, value === UNGROUPED_VALUE ? null : value)
            }
          >
            {folders.map((folder) => (
              <DropdownMenuRadioItem key={folder.id} value={folder.id}>
                {folder.name}
              </DropdownMenuRadioItem>
            ))}
            {folders.length > 0 && <DropdownMenuSeparator />}
            <DropdownMenuRadioItem value={UNGROUPED_VALUE}>
              {t("library.folders.root")}
            </DropdownMenuRadioItem>
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    ) : null;

  return (
    <motion.li
      className="group relative transition-colors hover:bg-accent/50"
      // Demo only: chapter 2's list grows 0 → 3 → 7 across three steps and
      // the step says the bases are being created; rows that pop in all at
      // once read as a reload. Keyed by id, so a refetch that grows the list
      // animates only the new rows. Off outside the demo and under reduced
      // motion (initial={false} renders the resting state).
      initial={demoEntrance ? { opacity: 0, y: 6 } : false}
      animate={{ opacity: 1, y: 0 }}
      transition={{
        duration: 0.24,
        delay: Math.min(index, 8) * 0.06,
        ease: "easeOut",
      }}
    >
      {/* Stretched link: covers the whole row for navigation, sits behind the
          content so the picker button (pointer-events-auto) stays clickable. */}
      <Link
        {...drag}
        href={`/data/${row.id}`}
        aria-label={row.name}
        title={row.description ?? row.name}
        className={cn(
          "absolute inset-0 z-0 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
          drag.draggable && "cursor-grab active:cursor-grabbing",
        )}
      >
        {drag.draggable && (
          <span
            title={t("library.folders.moveRow", { name: row.name })}
            aria-hidden="true"
            className="absolute inset-y-0 left-0 flex w-6 items-center justify-center text-muted-foreground/70 group-hover:text-foreground"
          >
            <GripVertical className="size-4" />
          </span>
        )}
      </Link>
      <div className="pointer-events-none relative z-10 grid min-h-[62px] grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-1 py-2 lg:grid-cols-[32%_10%_17%_20%_1fr_auto] lg:gap-0 lg:px-3">
        <div
          className={cn(
            "flex min-w-0 items-center gap-3 pr-2",
            drag.draggable && "pl-6 lg:pl-3",
          )}
        >
          {tile}
          <div className="min-w-0">
            <span className="block truncate text-sm font-medium group-hover:text-primary">
              {row.name}
            </span>
            {row.state === "unknown" || !row.state ? (
              <p className="truncate text-xs text-muted-foreground">
                {row.description}
              </p>
            ) : (
              <div className="text-xs text-muted-foreground lg:hidden">
                {itemCountLabel}
                {row.lastIngestedAt && (
                  <>
                    {" "}
                    · <RelativeTime date={row.lastIngestedAt} />
                  </>
                )}
              </div>
            )}
          </div>
        </div>
        <span className="hidden text-sm tabular-nums text-muted-foreground lg:block">
          {row.itemCount?.toLocaleString() ?? "—"}
        </span>
        <Status state={row.state ?? "unknown"} count={row.affected} />
        <div className="hidden min-w-0 pr-2 text-[13px] text-muted-foreground lg:flex">
          {row.agents?.length ? (
            <TooltipProvider delayDuration={180}>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Link
                    href={`/data/${row.id}?tab=agents`}
                    prefetch={false}
                    aria-label={`${studio("agents")} · ${row.agents.map((a) => a.name).join(", ")}`}
                    className="pointer-events-auto inline-flex min-w-0 items-center gap-1.5 rounded-md hover:text-primary focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <AgentIcon />
                    <span className="truncate">{row.agents[0].name}</span>
                    {row.agents.length > 1 && (
                      <span className="shrink-0 rounded-md bg-muted px-1.5 py-0.5 text-xs font-medium tabular-nums text-foreground">
                        +{row.agents.length - 1}
                      </span>
                    )}
                  </Link>
                </TooltipTrigger>
                <TooltipContent align="start" className="max-w-xs">
                  {row.agents.map((agent) => (
                    <span key={agent.id} className="block break-words">
                      {agent.name}
                    </span>
                  ))}
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>
          ) : (
            "—"
          )}
        </div>
        <span className="hidden text-[13px] text-muted-foreground lg:block">
          {row.lastIngestedAt ? (
            <RelativeTime date={row.lastIngestedAt} />
          ) : (
            "—"
          )}
        </span>
        <div className="pointer-events-auto flex items-center">
          {moveMenu}
          {prefs && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  aria-label={studio("more", { name: row.name })}
                  variant="ghost"
                  size="icon"
                  className="size-8 text-muted-foreground"
                >
                  <Ellipsis className="size-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={() => prefs.toggle(row.id)}>
                  <Pin className="mr-2 size-4" />
                  {studio(pinned ? "unpin" : "pin", { name: row.name })}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </div>
    </motion.li>
  );
}
