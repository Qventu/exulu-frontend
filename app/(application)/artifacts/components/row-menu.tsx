"use client";

import { Archive, ArchiveRestore, ChevronDown, ChevronUp, Copy, Download, ExternalLink, FileUp, FolderInput, History, Link2, MoreHorizontal, Pencil, Share2, Trash2 } from "@/components/icons";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

import type { ArtifactListItem } from "../items";

export interface ArtifactRowMenuProps {
  item: ArtifactListItem;
  /** A backend without the artifact library: no versions, collections or archive. */
  legacy?: boolean;
  /** Whether the row's detail is unfolded — the first item folds or unfolds it. */
  detailsOpen: boolean;
  onToggleDetails: () => void;
  /** Where focus goes when the menu closes; the row sends it to a detail it has just unfolded. */
  onCloseAutoFocus?: (event: Event) => void;
  /** The agent links dialog. Only passed where linking is allowed (artifact-row.tsx canLink). */
  onAgents?: () => void;
  /** Whether agents are bound already: "Manage agents" instead of "Link agent". */
  agentsLinked: boolean;
  onOpenInNewTab: () => void;
  onCopyLink: () => void;
  onDownload: () => void;
  /** Title, description, tags, collection, kind and the address (details-dialog.tsx). */
  onEdit: () => void;
  /** Upload a new file behind the same link (replace-file-dialog.tsx). */
  onReplace: () => void;
  onVersions: () => void;
  onMove: () => void;
  /** Archive, or — for an archived artifact — bring it back. */
  onArchive: () => void;
  onSharing: () => void;
  onDelete: () => void;
}

/**
 * The per-row "…" menu: the row's detail and the quick actions for everyone,
 * and — for the creator or a super admin — edit details, replace file,
 * versions, move to a collection, sharing, agent links, archive and delete.
 */
export function ArtifactRowMenu({ item, legacy = false, detailsOpen, onToggleDetails, onCloseAutoFocus, onAgents, agentsLinked, onOpenInNewTab, onCopyLink, onDownload, onEdit, onReplace, onVersions, onMove, onArchive, onSharing, onDelete }: ArtifactRowMenuProps) {
  const t = useTranslations("artifacts");
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="ghost" size="icon" aria-label={`${t("moreActions")}: ${item.displayTitle}`} title={t("moreActions")}>
          <MoreHorizontal aria-hidden="true" className="size-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56" onCloseAutoFocus={onCloseAutoFocus}>
        <DropdownMenuItem onSelect={onToggleDetails}>
          {detailsOpen ? <ChevronUp aria-hidden="true" className="mr-2 size-4" /> : <ChevronDown aria-hidden="true" className="mr-2 size-4" />}
          {detailsOpen ? t("hideDetails") : t("showDetails")}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={onOpenInNewTab}>
          <ExternalLink aria-hidden="true" className="mr-2 size-4" />
          {t("openInNewTab")}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={onCopyLink}>
          <Copy aria-hidden="true" className="mr-2 size-4" />
          {t("copyLink")}
        </DropdownMenuItem>
        {(!item.type.inline || item.type.kind === "template") && (
          <DropdownMenuItem onSelect={onDownload}>
            <Download aria-hidden="true" className="mr-2 size-4" />
            {t("download")}
          </DropdownMenuItem>
        )}
        {item.canManage && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={onEdit}>
              <Pencil aria-hidden="true" className="mr-2 size-4" />
              {t("editDetails")}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={onReplace}>
              <FileUp aria-hidden="true" className="mr-2 size-4" />
              {t("replaceFile")}
            </DropdownMenuItem>
            {!legacy && (
              <>
                <DropdownMenuItem onSelect={onVersions}>
                  <History aria-hidden="true" className="mr-2 size-4" />
                  {t("versions")}
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={onMove}>
                  <FolderInput aria-hidden="true" className="mr-2 size-4" />
                  {t("moveToCollection")}
                </DropdownMenuItem>
              </>
            )}
            <DropdownMenuItem onSelect={onSharing}>
              <Share2 aria-hidden="true" className="mr-2 size-4" />
              {t("sharing")}
            </DropdownMenuItem>
            {onAgents && (
              <DropdownMenuItem onSelect={onAgents}>
                <Link2 aria-hidden="true" className="mr-2 size-4" />
                {agentsLinked ? t("manageAgents") : t("linkAgent")}
              </DropdownMenuItem>
            )}
            <DropdownMenuSeparator />
            {!legacy && (
              <DropdownMenuItem onSelect={onArchive}>
                {item.archived ? <ArchiveRestore aria-hidden="true" className="mr-2 size-4" /> : <Archive aria-hidden="true" className="mr-2 size-4" />}
                {item.archived ? t("unarchive") : t("archive")}
              </DropdownMenuItem>
            )}
            <DropdownMenuItem onSelect={onDelete} className="text-destructive focus:text-destructive">
              <Trash2 aria-hidden="true" className="mr-2 size-4" />
              {t("delete")}
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
