"use client";

/**
 * One artifact in the table, and the detail that unfolds beneath it.
 *
 * The row is dense on purpose: the display title with the description (or a
 * file name that says something) under it, a few chips, and the columns.
 * There is no "Open" button — the whole row opens the artifact. The title
 * is a real link (the keyboard and screen-reader path); the row's own click
 * handler is a pointer convenience on top and steps aside for anything
 * interactive inside the row and for content Radix portals out of it (React
 * bubbles events through portals, the DOM does not — hence `contains`).
 *
 * A template is the one exception to "no button": what people do with a
 * template is download it or put a new file behind it, so those two are
 * visible in the row (from `lg`; below that they are in the detail and the
 * menu).
 *
 * Dropping exactly one file on a row the viewer may manage hands the file to
 * the replace dialog — which still shows the type-change warning and still
 * waits for "Replace". Rows the viewer cannot manage refuse the drag.
 */

import { AgentIcon, ChevronDown, Clock, Copy, Download, FileUp, Globe, History, Link2, Lock, Users } from "@/components/icons";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { useRouter } from "next/navigation";
import * as React from "react";

import { FavoriteToggle } from "@/components/primitives/favorite-toggle";
import { RelativeTime } from "@/components/primitives/relative-time";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { TableCell, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";

import { secondLine } from "../artifact-view";
import { formatDate } from "../format";
import type { ArtifactListItem } from "../items";
import { KIND_ICON } from "../kind-icon";
import { ArtifactRowMenu } from "./row-menu";

/** At most this many tag chips in the row; the rest is "+n" and lives in the detail. */
export const MAX_ROW_TAGS = 3;

/** Clicks on these never open the artifact. */
const INTERACTIVE = 'a,button,input,select,textarea,label,[role="checkbox"],[role="menuitem"],[data-row-ignore]';

export interface ArtifactRowActions {
  onOpenInNewTab: (item: ArtifactListItem) => void;
  onCopyLink: (item: ArtifactListItem) => void;
  onDownload: (item: ArtifactListItem) => void;
  onEdit: (item: ArtifactListItem) => void;
  /** With a file: it was dropped on the row and prefills the dialog. */
  onReplace: (item: ArtifactListItem, file?: File) => void;
  onVersions: (item: ArtifactListItem) => void;
  onMove: (item: ArtifactListItem) => void;
  /** Toggles: archives a live artifact, brings an archived one back. */
  onArchive: (item: ArtifactListItem) => void;
  onSharing: (item: ArtifactListItem) => void;
  onAgents: (item: ArtifactListItem) => void;
  onDelete: (item: ArtifactListItem) => void;
  /** A tag chip was clicked: filter the list by it. */
  onTagClick: (tag: string) => void;
  /** Something other than exactly one file was dropped on a row. */
  onDropRejected: () => void;
}

export interface ArtifactRowProps {
  item: ArtifactListItem;
  /** The number of columns, for the detail row's cell. */
  columns: number;
  /** A backend without the artifact library: no usage, versions, tags, collections. */
  legacy: boolean;
  /** "Not opened for 90+ days" (artifact-view.ts isStale). */
  stale: boolean;
  /** What the owner column shows — "You", a name, or the unknown label. */
  owner: string;
  activeTag: string | null;
  canFavorite: boolean;
  favorite: boolean;
  onToggleFavorite: () => void;
  selected: boolean;
  onSelect: (checked: boolean) => void;
  actions: ArtifactRowActions;
}

function AccessBadge({ item }: { item: ArtifactListItem }) {
  const t = useTranslations("artifacts");
  const Icon = item.authMode === "public" ? Globe : item.authMode === "password" ? Lock : Users;
  const label = item.authMode === "public" ? t("accessPublic") : item.authMode === "password" ? t("accessPassword") : t("accessLogin");
  return (
    <Badge variant="outline" className="max-w-full gap-1 whitespace-normal [overflow-wrap:anywhere]">
      <Icon aria-hidden="true" className="size-3" />
      {label}
    </Badge>
  );
}

function TagChip({ tag, active, onClick }: { tag: string; active: boolean; onClick: () => void }) {
  const t = useTranslations("artifacts");
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      aria-label={t("filterByTag", { tag })}
      className={cn(
        "inline-flex h-5 max-w-32 shrink-0 items-center rounded-md px-1.5 text-xs transition-colors",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        active ? "bg-primary text-primary-foreground" : "bg-secondary text-secondary-foreground hover:bg-secondary/70",
      )}
    >
      <span className="truncate">{tag}</span>
    </button>
  );
}

/** "Used by: Excel export · Agent: Pitch agent" — recorded by the backend, shown as it is, edited nowhere. */
export function usedByParts(item: Pick<ArtifactListItem, "usedBy" | "agentSlots">, agentLabel: (name: string) => string): string[] {
  const tools = [...new Set(item.usedBy.map((use) => use.name).filter(Boolean))];
  const agents = [...new Set(item.agentSlots.map((slot) => slot.agentName ?? slot.key).filter(Boolean))];
  return [...tools, ...agents.map(agentLabel)];
}

function Detail({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("min-w-0", className)}>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 min-w-0 text-sm text-foreground">{children}</dd>
    </div>
  );
}

function RowDetail({ item, legacy, stale, owner, activeTag, actions }: Pick<ArtifactRowProps, "item" | "legacy" | "stale" | "owner" | "activeTag" | "actions">) {
  const t = useTranslations("artifacts");
  const uses = usedByParts(item, (name) => t("usedByAgent", { name }));
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const modifiedBy = item.updatedByMe ? t("you") : item.updatedBy?.name;

  return (
    <div className="flex flex-col gap-3 px-1 py-1 [overflow-wrap:anywhere]">
      <p className="font-medium">{item.displayTitle}</p>
      {!legacy && (
        <p className="text-sm">
          <span className="text-muted-foreground">{t("usedBy")} </span>
          {uses.length > 0 ? uses.join(" · ") : <span className="text-muted-foreground">{t("usedByNone")}</span>}
        </p>
      )}
      {item.description ? <p className="max-w-prose text-sm text-muted-foreground">{item.description}</p> : null}
      <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-4">
        <Detail label={t("columnType")}>{t(item.type.labelKey)}</Detail>
        <Detail label={t("detailFile")}>
          <span className="break-all">{item.filename}</span>
        </Detail>
        <Detail label={t("columnAccess")}>
          <span className="flex flex-wrap items-center gap-2">
            <AccessBadge item={item} />
            {item.expired ? t("expired") : item.expiresAt ? t("expires", { date: formatDate(item.expiresAt) }) : null}
          </span>
        </Detail>
        <Detail label={t("columnOwner")}>{owner}</Detail>
        <Detail label={t("columnCreated")}>{formatDate(item.createdAt)}</Detail>
        <Detail label={t("columnModified")}>{modifiedBy ? t("modifiedBy", { date: formatDate(item.updatedAt), name: modifiedBy }) : formatDate(item.updatedAt)}</Detail>
        {!legacy && (
          <>
            <Detail label={t("columnLastOpened")}>
              {item.lastOpenedAt ? formatDate(item.lastOpenedAt) : t("neverOpened")}
              {stale ? <span className="block text-xs text-muted-foreground">{t("stale")}</span> : null}
            </Detail>
            <Detail label={t("columnOpens")}>{item.opens30d ?? 0}</Detail>
            <Detail label={t("fieldCollection")}>{item.collection ?? t("ungrouped")}</Detail>
            <Detail label={t("detailVersions")}>
              <span className="flex flex-wrap items-center gap-2">
                {t("versionsKept", { count: item.versionCount })}
                {item.canManage ? (
                  <Button type="button" variant="outline" size="sm" className="h-7 px-2 text-xs" onClick={() => actions.onVersions(item)}>
                    {t("versions")}
                  </Button>
                ) : null}
              </span>
            </Detail>
            {item.tags.length > 0 ? (
              <Detail label={t("fieldTags")} className="sm:col-span-2">
                <span className="flex flex-wrap gap-1.5">
                  {item.tags.map((tag) => (
                    <TagChip key={tag} tag={tag} active={activeTag === tag} onClick={() => actions.onTagClick(tag)} />
                  ))}
                </span>
              </Detail>
            ) : null}
          </>
        )}
        <Detail label={t("detailLink")} className="sm:col-span-2">
          <span className="flex min-w-0 items-center gap-1">
            <span className="truncate font-mono text-xs">{`${origin}${item.shareUrl}`}</span>
            <Button type="button" variant="ghost" size="icon" className="size-8 shrink-0" aria-label={`${t("copyLink")}: ${item.displayTitle}`} onClick={() => actions.onCopyLink(item)}>
              <Copy aria-hidden="true" className="size-4" />
            </Button>
          </span>
        </Detail>
      </dl>
      {item.type.kind === "template" ? (
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" variant="outline" onClick={() => actions.onDownload(item)}>
            <Download aria-hidden="true" className="mr-1.5 size-4" />
            {t("download")}
          </Button>
          {item.canManage ? (
            <Button type="button" size="sm" variant="outline" onClick={() => actions.onReplace(item)}>
              <FileUp aria-hidden="true" className="mr-1.5 size-4" />
              {t("replaceFile")}
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

const draggingFiles = (event: React.DragEvent) => Array.from(event.dataTransfer?.types ?? []).includes("Files");

export function ArtifactRow({ item, columns, legacy, stale, owner, activeTag, canFavorite, favorite, onToggleFavorite, selected, onSelect, actions }: ArtifactRowProps) {
  const t = useTranslations("artifacts");
  const router = useRouter();
  const detailId = React.useId();
  const [expanded, setExpanded] = React.useState(false);
  const [dropTarget, setDropTarget] = React.useState(false);

  const Icon = KIND_ICON[item.type.kind];
  const template = item.type.kind === "template";
  const canLink = item.canManage && item.authMode === "regular" && /\.html?$/i.test(item.filename) && !item.archived && !item.expired;
  const second = secondLine(item);
  const shownTags = item.tags.slice(0, MAX_ROW_TAGS);
  const moreTags = item.tags.length - shownTags.length;
  const modifiedBy = item.updatedByMe ? t("you") : item.updatedBy?.name;

  const onRowClick = (event: React.MouseEvent<HTMLTableRowElement>) => {
    if (event.defaultPrevented || event.button !== 0) return;
    const target = event.target as HTMLElement;
    // Portaled content (the row menu, tooltips) reaches this handler through
    // React's tree but is not inside the row in the DOM.
    if (!event.currentTarget.contains(target)) return;
    if (target.closest(INTERACTIVE)) return;
    // Selecting text in the row is not a click on it.
    if (window.getSelection()?.toString()) return;
    if (event.metaKey || event.ctrlKey) window.open(item.href, "_blank", "noopener,noreferrer");
    else router.push(item.href);
  };

  // A file dragged over a row: a manageable row accepts it (highlighted), any
  // other row refuses it — cancelled with dropEffect "none", so the browser
  // neither drops there nor navigates to the file.
  const onDragOver = (event: React.DragEvent<HTMLTableRowElement>) => {
    if (!draggingFiles(event)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = item.canManage ? "copy" : "none";
    if (item.canManage && !dropTarget) setDropTarget(true);
  };
  const onDragLeave = (event: React.DragEvent<HTMLTableRowElement>) => {
    if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
    setDropTarget(false);
  };
  const onDrop = (event: React.DragEvent<HTMLTableRowElement>) => {
    if (!draggingFiles(event)) return;
    event.preventDefault();
    setDropTarget(false);
    if (!item.canManage) return;
    const files = Array.from(event.dataTransfer.files);
    if (files.length === 1) actions.onReplace(item, files[0]);
    else actions.onDropRejected();
  };

  return (
    <>
      <TableRow
        data-state={selected ? "selected" : undefined}
        data-drop-target={dropTarget ? "true" : undefined}
        className={cn(
          "group cursor-pointer",
          item.expired && "text-muted-foreground",
          expanded && "border-b-0",
          dropTarget && "bg-primary/10 outline outline-2 -outline-offset-2 outline-primary hover:bg-primary/10",
        )}
        onClick={onRowClick}
        onDragOver={onDragOver}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
      >
        <TableCell data-row-ignore className="hidden py-1.5 pr-0 md:table-cell">
          <Checkbox checked={selected} onCheckedChange={(checked) => onSelect(checked === true)} aria-label={t("selectArtifact", { name: item.displayTitle })} />
        </TableCell>
        <TableCell data-row-ignore className="px-1 py-1.5 md:px-2">
          {canFavorite && <FavoriteToggle pressed={favorite} onToggle={onToggleFavorite} label={favorite ? t("unfavorite") : t("favorite")} />}
        </TableCell>
        <TableCell className="py-1.5 pl-1">
          <div className="flex min-w-0 items-start gap-3">
            <span className="library-symbol flex size-8 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
              <Icon aria-hidden="true" className="size-4" />
            </span>
            <div className="flex min-w-0 flex-1 flex-col">
              <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                <Link
                  href={item.href}
                  title={item.displayTitle}
                  className={cn("line-clamp-2 min-w-0 basis-full rounded-sm font-medium [overflow-wrap:anywhere] outline-none focus-visible:ring-2 focus-visible:ring-ring", !item.expired && "text-foreground")}
                  aria-label={`${t("open")}: ${item.displayTitle}`}
                >
                  {item.displayTitle}
                </Link>
                {dropTarget ? (
                  <Badge className="shrink-0 gap-1">
                    <FileUp aria-hidden="true" className="size-3" />
                    {t("dropToReplace")}
                  </Badge>
                ) : null}
                {item.expired ? (
                  <Badge variant="outline" className="shrink-0">
                    {t("expired")}
                  </Badge>
                ) : null}
                {item.versionCount > 0 ? (
                  item.canManage ? (
                    <button
                      type="button"
                      onClick={() => actions.onVersions(item)}
                      title={t("versionsKept", { count: item.versionCount })}
                      aria-label={`${t("versionsKept", { count: item.versionCount })}: ${item.displayTitle}`}
                      className="inline-flex h-5 shrink-0 items-center gap-0.5 rounded-md border px-1 text-xs tabular-nums text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <History aria-hidden="true" className="size-3" />
                      {item.versionCount}
                    </button>
                  ) : (
                    <span title={t("versionsKept", { count: item.versionCount })} className="inline-flex h-5 shrink-0 items-center gap-0.5 rounded-md border px-1 text-xs tabular-nums text-muted-foreground">
                      <History aria-hidden="true" className="size-3" />
                      <span aria-hidden="true">{item.versionCount}</span>
                      <span className="sr-only">{t("versionsKept", { count: item.versionCount })}</span>
                    </span>
                  )
                ) : null}
                {item.type.fileKind === "app"
                  ? item.agentSlots.slice(0, 2).map((slot) => (
                      <Badge key={slot.key} variant="outline" className="inline-flex h-5 max-w-full gap-1 px-1.5 font-normal" title={t("usedByAgent", { name: slot.agentName ?? slot.key })}>
                        <AgentIcon aria-hidden="true" className="size-3 shrink-0" />
                        <span className="truncate">{slot.agentName ?? slot.key}</span>
                        <span className="sr-only">{t("agentBound")}</span>
                      </Badge>
                    ))
                  : null}
                {canLink && (
                  <button type="button" onClick={() => actions.onAgents(item)}
                    className="inline-flex min-h-7 max-w-full items-center gap-1 rounded-md px-1.5 text-xs font-medium text-primary hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:min-h-6">
                    <Link2 aria-hidden="true" className="size-3.5 shrink-0" />
                    <span className="truncate">{item.agentSlots.length ? t("manageAgents") : t("linkAgent")}</span>
                    <span className="sr-only"> {item.displayTitle}</span>
                  </button>
                )}
                {shownTags.length > 0 ? (
                  <span className="library-tags flex min-w-0 flex-wrap items-center gap-1">
                    {shownTags.map((tag) => (
                      <TagChip key={tag} tag={tag} active={activeTag === tag} onClick={() => actions.onTagClick(tag)} />
                    ))}
                    {moreTags > 0 ? (
                      <button
                        type="button"
                        onClick={() => setExpanded(true)}
                        aria-label={t("moreTags", { count: moreTags })}
                        className="inline-flex h-5 items-center rounded-md px-1 text-xs text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {`+${moreTags}`}
                      </button>
                    ) : null}
                  </span>
                ) : null}
              </div>
              <div className="mt-1 flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-muted-foreground">
                {second ? <span className="truncate">{second.text}</span> : null}
                <span className="library-inline-type truncate">
                  {t(item.type.labelKey)}
                </span>
                <span className="library-inline-access [overflow-wrap:anywhere]">
                  {t(item.authMode==="public"?"accessPublic":item.authMode==="password"?"accessPassword":"accessLogin")}
                </span>
                {stale ? (
                  <span className="inline-flex max-w-full items-center gap-1">
                    {second ? <span aria-hidden="true">·</span> : null}
                    <Clock aria-hidden="true" className="size-3" />
                    {t("stale")}
                  </span>
                ) : null}
              </div>
            {template ? (
              <div className="library-template mt-1 flex flex-wrap items-center gap-1">
                <Button type="button" size="sm" variant="outline" className="h-8" onClick={() => actions.onDownload(item)} aria-label={`${t("download")}: ${item.displayTitle}`}>
                  <Download aria-hidden="true" className="mr-1.5 size-4" />
                  {t("download")}
                </Button>
                {item.canManage ? (
                  <Button type="button" size="sm" variant="ghost" className="h-8" onClick={() => actions.onReplace(item)} aria-label={`${t("replaceFile")}: ${item.displayTitle}`}>
                    <FileUp aria-hidden="true" className="mr-1.5 size-4" />
                    {t("replaceFile")}
                  </Button>
                ) : null}
              </div>
            ) : null}
            </div>
          </div>
        </TableCell>
        <TableCell className="library-type py-1.5">
          <Badge variant="secondary">{t(item.type.labelKey)}</Badge>
        </TableCell>
        <TableCell className="library-owner truncate py-1.5 text-sm">{owner}</TableCell>
        <TableCell className="library-date py-1.5 text-sm">
          <span className="block whitespace-nowrap tabular-nums text-muted-foreground">{formatDate(item.updatedAt)}</span>
          {modifiedBy ? <span className="block truncate text-xs text-muted-foreground">{modifiedBy}</span> : null}
        </TableCell>
        {!legacy && (
          <>
            <TableCell className="library-usage truncate py-1.5 text-sm text-muted-foreground">
              {item.lastOpenedAt ? <RelativeTime date={item.lastOpenedAt} /> : t("neverOpened")}
            </TableCell>
            <TableCell className="library-usage truncate py-1.5 text-right text-sm tabular-nums text-muted-foreground">{item.opens30d ?? 0}</TableCell>
          </>
        )}
        <TableCell className="library-access py-1.5">
          <AccessBadge item={item} />
        </TableCell>
        <TableCell data-row-ignore className="library-actions py-1.5 pl-0 pr-2">
          <div className="flex items-center justify-end">
            <Button type="button" variant="ghost" size="icon" className="hidden md:inline-flex" aria-label={`${t("copyLink")}: ${item.displayTitle}`} title={t("copyLink")} onClick={() => actions.onCopyLink(item)}>
              <Copy aria-hidden="true" className="size-4" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-expanded={expanded}
              aria-controls={expanded ? detailId : undefined}
              aria-label={`${expanded ? t("hideDetails") : t("showDetails")}: ${item.displayTitle}`}
              title={expanded ? t("hideDetails") : t("showDetails")}
              onClick={() => setExpanded((open) => !open)}
            >
              <ChevronDown aria-hidden="true" className={cn("size-4 transition-transform duration-200 ease-in-out motion-reduce:transition-none", expanded && "rotate-180")} />
            </Button>
            <ArtifactRowMenu
              item={item}
              legacy={legacy}
              onOpenInNewTab={() => actions.onOpenInNewTab(item)}
              onCopyLink={() => actions.onCopyLink(item)}
              onDownload={() => actions.onDownload(item)}
              onEdit={() => actions.onEdit(item)}
              onReplace={() => actions.onReplace(item)}
              onVersions={() => actions.onVersions(item)}
              onMove={() => actions.onMove(item)}
              onArchive={() => actions.onArchive(item)}
              onSharing={() => actions.onSharing(item)}
              onDelete={() => actions.onDelete(item)}
            />
          </div>
        </TableCell>
      </TableRow>
      {expanded ? (
        <TableRow id={detailId} data-artifact-detail className="bg-muted/30 hover:bg-muted/30">
          <TableCell colSpan={columns} className="py-3">
            <RowDetail item={item} legacy={legacy} stale={stale} owner={owner} activeTag={activeTag} actions={actions} />
          </TableCell>
        </TableRow>
      ) : null}
    </>
  );
}
