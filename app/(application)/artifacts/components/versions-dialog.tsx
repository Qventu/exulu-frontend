"use client";

/**
 * "Versions…": the file behind an artifact and the older files the backend
 * kept when it was replaced — at most five in all, the current one plus
 * four. Each older file can be downloaded or made current again; restoring
 * turns the file that was current into the newest version, so nothing is
 * lost by trying.
 *
 * Creator or super admin only: the list comes from GET …/settings, which
 * refuses everyone else. Restore is confirmed in place (the row's button
 * swaps to "Restore this file?" + cancel) rather than in a second dialog —
 * one overlay at a time (components/primitives/confirm-dialog.tsx).
 */

import { Download, History, RotateCcw } from "@/components/icons";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { sharedArtifactsApi, type ArtifactVersion, type ShareSettings } from "@/lib/api/shared-artifacts";
import { displayFilename } from "@/lib/artifacts/artifact-type";

import { formatDate } from "../format";
import type { ArtifactListItem } from "../items";

/** The backend keeps the current file plus this many older ones. */
export const MAX_OLDER_VERSIONS = 4;

/** Hands a blob to the browser as a download under `filename`. */
function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export interface VersionsDialogProps {
  /** The artifact whose files to show; null keeps the dialog closed. */
  item: ArtifactListItem | null;
  onOpenChange: (open: boolean) => void;
  /** Called with the share name after an older file became the current one. */
  onRestored: (name: string) => void;
}

export function VersionsDialog({ item, onOpenChange, onRestored }: VersionsDialogProps) {
  const t = useTranslations("artifacts");
  const [settings, setSettings] = React.useState<ShareSettings | null>(null);
  const [failed, setFailed] = React.useState(false);
  /** The s3key whose Restore button is showing its confirmation. */
  const [confirming, setConfirming] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState<string | null>(null);
  const name = item?.name ?? null;

  const load = React.useCallback(async (shareName: string, isCurrent: () => boolean) => {
    try {
      const result = await sharedArtifactsApi.getSettings(shareName);
      if (isCurrent()) setSettings(result);
    } catch {
      if (isCurrent()) setFailed(true);
    }
  }, []);

  React.useEffect(() => {
    if (name === null) return;
    let current = true;
    setSettings(null);
    setFailed(false);
    setConfirming(null);
    setBusy(null);
    void load(name, () => current);
    return () => {
      current = false;
    };
  }, [name, load]);

  const versions: ArtifactVersion[] = Array.isArray(settings?.versions) ? settings.versions : [];

  const download = async (version: ArtifactVersion) => {
    if (!name || busy) return;
    setBusy(version.s3key);
    try {
      saveBlob(await sharedArtifactsApi.downloadVersion(name, version.s3key), version.filename);
    } catch (err) {
      toast.error(t("versionDownloadFailed"), { description: err instanceof Error ? err.message : undefined });
    } finally {
      setBusy(null);
    }
  };

  const restore = async (version: ArtifactVersion) => {
    if (!name || busy) return;
    setBusy(version.s3key);
    try {
      await sharedArtifactsApi.restoreVersion(name, version.s3key);
      toast.success(t("versionRestored", { filename: version.filename }));
      onRestored(name);
      setConfirming(null);
      // The list changed shape: what was current is now the newest version.
      await load(name, () => true);
    } catch (err) {
      toast.error(t("versionRestoreFailed"), { description: err instanceof Error ? err.message : undefined });
    } finally {
      setBusy(null);
    }
  };

  return (
    <Dialog open={name !== null} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent className="flex max-h-[85dvh] max-w-xl flex-col">
        <DialogHeader>
          <DialogTitle>{t("versionsTitle", { name: item?.displayTitle ?? "" })}</DialogTitle>
          <DialogDescription>{t("versionsDescription", { max: MAX_OLDER_VERSIONS + 1, older: MAX_OLDER_VERSIONS })}</DialogDescription>
        </DialogHeader>

        <div className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1">
          {failed ? (
            <p className="text-sm text-destructive">{t("versionsLoadFailed")}</p>
          ) : !settings ? (
            <div className="space-y-2" aria-busy="true">
              <Skeleton className="h-14 w-full" />
              <Skeleton className="h-14 w-full" />
            </div>
          ) : (
            <ul className="divide-y rounded-md border">
              <li className="flex items-center gap-3 px-3 py-2.5">
                <History aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{displayFilename(settings.s3key)}</p>
                  <p className="text-xs text-muted-foreground">{t("versionCurrentHint")}</p>
                </div>
                <Badge variant="secondary" className="shrink-0">
                  {t("versionCurrent")}
                </Badge>
              </li>
              {versions.map((version) => {
                const isConfirming = confirming === version.s3key;
                const isBusy = busy === version.s3key;
                return (
                  <li key={version.s3key} className="flex flex-col gap-2 px-3 py-2.5 sm:flex-row sm:items-center sm:gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{version.filename}</p>
                      <p className="text-xs text-muted-foreground">
                        {version.replaced_by
                          ? t("versionReplacedBy", { date: formatDate(version.replaced_at), name: version.replaced_by.name })
                          : t("versionReplaced", { date: formatDate(version.replaced_at) })}
                      </p>
                    </div>
                    {isConfirming ? (
                      <div className="flex shrink-0 items-center gap-2">
                        <Button type="button" size="sm" disabled={busy !== null} aria-busy={isBusy} onClick={() => void restore(version)}>
                          {t("versionRestoreConfirm")}
                        </Button>
                        <Button type="button" size="sm" variant="outline" disabled={busy !== null} onClick={() => setConfirming(null)}>
                          {t("cancel")}
                        </Button>
                      </div>
                    ) : (
                      <div className="flex shrink-0 items-center gap-2">
                        <Button type="button" size="sm" variant="outline" disabled={busy !== null} aria-label={`${t("download")}: ${version.filename}`} onClick={() => void download(version)}>
                          <Download aria-hidden="true" className="mr-1.5 size-4" />
                          {t("download")}
                        </Button>
                        <Button type="button" size="sm" variant="outline" disabled={busy !== null} aria-label={`${t("versionRestore")}: ${version.filename}`} onClick={() => setConfirming(version.s3key)}>
                          <RotateCcw aria-hidden="true" className="mr-1.5 size-4" />
                          {t("versionRestore")}
                        </Button>
                      </div>
                    )}
                  </li>
                );
              })}
              {versions.length === 0 ? <li className="px-3 py-3 text-sm text-muted-foreground">{t("versionsEmpty")}</li> : null}
            </ul>
          )}
          {confirming ? (
            <p className="mt-3 text-xs text-muted-foreground" role="note">
              {t("versionRestoreHint")}
            </p>
          ) : null}
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={busy !== null}>
            {t("close")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
