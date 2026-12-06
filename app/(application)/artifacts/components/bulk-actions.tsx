"use client";

/**
 * The bulk side of the Artifacts page: the selection bar and the dialogs
 * behind its actions — move to a collection, add or remove tags, archive or
 * unarchive, change who has access, delete.
 *
 * Every action goes through bulk-ops.ts: only the rows the viewer may manage
 * are sent, four at a time, and the outcome is reported as "n of m changed"
 * with what was skipped or failed. The parent refetches once when a run is
 * over (`onDone`).
 *
 * Bulk sharing is narrower than a single artifact's sharing dialog on
 * purpose (see BulkSharing in bulk-ops.ts): access mode, password and rights
 * scope — never expiry, never agent assignments.
 */

import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";

import { BulkActionBar, type BulkActionBarAction } from "@/components/primitives/bulk-action-bar";
import { ConfirmDialog } from "@/components/primitives/confirm-dialog";
import { RBACControl } from "@/components/rbac";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { ShareAuthMode, ShareRbac } from "@/lib/api/shared-artifacts";

import { manageable, type BulkResult } from "../bulk";
import { addTags, applySharing, bulkSharingBlocker, bulkSharingClearsRelease, deleteArtifacts, moveToCollection, removeTags, setArchived } from "../bulk-ops";
import type { ArtifactListItem } from "../items";
import { CollectionField } from "./collection-field";
import { asRightsMode, EMPTY_RBAC, RIGHTS_MODES, type RightsMode } from "./sharing-form";
import { TagInput } from "./tag-input";

type T = ReturnType<typeof useTranslations<"artifacts">>;

export type BulkOperation = "collection" | "addTags" | "removeTags" | "archive" | "unarchive" | "sharing" | "delete";

/**
 * One toast for a finished run. A single artifact that changed gets the
 * sentence written for it (`single`); everything else is "n of m changed",
 * with what was skipped (not the viewer's to change) and what failed.
 */
export function toastBulkResult(t: T, result: BulkResult, single?: string): void {
  const changed = result.changed.length;
  const details = [
    result.skipped > 0 ? t("bulkSkipped", { count: result.skipped }) : null,
    result.failed.length > 0 ? t("bulkFailed", { count: result.failed.length, message: result.failed[0]!.message }) : null,
  ].filter((part): part is string => part !== null);
  const description = details.length > 0 ? details.join(" ") : undefined;

  if (single && result.selected === 1 && changed === 1) toast.success(single);
  else if (changed === 0 && details.length > 0) toast.error(t("bulkChanged", { changed, selected: result.selected }), { description });
  else toast.success(t("bulkChanged", { changed, selected: result.selected }), { description });
}

/** The line every bulk dialog carries: how many of the selection will actually be touched. */
function TargetNote({ items }: { items: readonly ArtifactListItem[] }) {
  const t = useTranslations("artifacts");
  const targets = manageable(items).length;
  if (items.length <= 1 && targets === items.length) return null;
  return (
    <p className="text-xs text-muted-foreground" role="note">
      {targets === items.length ? t("bulkAppliesTo", { count: targets }) : t("bulkAppliesToSome", { count: targets, selected: items.length })}
    </p>
  );
}

interface BulkDialogProps {
  /** The artifacts to change; null keeps the dialog closed. */
  items: ArtifactListItem[] | null;
  onOpenChange: (open: boolean) => void;
  onDone: (result: BulkResult) => void;
}

/** A dialog that runs one bulk change: busy state, no closing mid-flight, result handed up. */
function useBulkRun(onOpenChange: (open: boolean) => void, onDone: (result: BulkResult) => void) {
  const [busy, setBusy] = React.useState(false);
  const run = async (work: () => Promise<BulkResult>) => {
    if (busy) return;
    setBusy(true);
    try {
      onDone(await work());
      onOpenChange(false);
    } finally {
      setBusy(false);
    }
  };
  return { busy, run };
}

export interface MoveToCollectionDialogProps extends BulkDialogProps {
  /** Collection names already in use. */
  collections: string[];
}

/** "Move to collection…" for one row or a selection: an existing name, a new one, or none. */
export function MoveToCollectionDialog({ items, collections, onOpenChange, onDone }: MoveToCollectionDialogProps) {
  const t = useTranslations("artifacts");
  const [value, setValue] = React.useState("");
  const { busy, run } = useBulkRun(onOpenChange, onDone);
  const open = items !== null;

  React.useEffect(() => {
    if (!items) return;
    // Prefilled when the whole selection already shares one collection.
    const names = new Set(items.map((item) => item.collection ?? ""));
    setValue(names.size === 1 ? [...names][0]! : "");
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the dialog opens
  }, [open]);

  const target = value.trim();
  const submit = () => items && void run(() => moveToCollection(items, target));

  return (
    <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{t("moveTitle")}</DialogTitle>
          <DialogDescription>{t("moveDescription")}</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="artifact-move-collection">{t("fieldCollection")}</Label>
            <CollectionField id="artifact-move-collection" value={value} onChange={setValue} collections={collections} disabled={busy} autoFocus />
          </div>
          {items ? <TargetNote items={items} /> : null}
        </form>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            {t("cancel")}
          </Button>
          <Button type="button" onClick={submit} disabled={busy}>
            {target ? t("moveSave") : t("moveClear")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

interface TagsDialogProps extends BulkDialogProps {
  mode: "add" | "remove";
  /** Tags in use anywhere — the suggestions when adding. */
  tags: string[];
}

function TagsDialog({ items, mode, tags, onOpenChange, onDone }: TagsDialogProps) {
  const t = useTranslations("artifacts");
  const [value, setValue] = React.useState<string[]>([]);
  const { busy, run } = useBulkRun(onOpenChange, onDone);
  const open = items !== null;

  React.useEffect(() => {
    if (open) setValue([]);
  }, [open, mode]);

  /** When removing: only tags the selection actually carries can be picked. */
  const carried = React.useMemo(() => [...new Set((items ?? []).flatMap((item) => item.tags))].sort(), [items]);
  const toggle = (tag: string) => setValue((current) => (current.includes(tag) ? current.filter((v) => v !== tag) : [...current, tag]));
  const submit = () => items && value.length > 0 && void run(() => (mode === "add" ? addTags(items, value) : removeTags(items, value)));

  return (
    <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{mode === "add" ? t("bulkAddTagsTitle") : t("bulkRemoveTagsTitle")}</DialogTitle>
          <DialogDescription>{mode === "add" ? t("bulkAddTagsDescription") : t("bulkRemoveTagsDescription")}</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          {mode === "add" ? (
            <div className="space-y-1.5">
              <Label htmlFor="artifact-bulk-tags">{t("fieldTags")}</Label>
              <TagInput id="artifact-bulk-tags" value={value} onChange={setValue} suggestions={tags} disabled={busy} unlimited />
            </div>
          ) : carried.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("bulkRemoveTagsNone")}</p>
          ) : (
            <div role="group" aria-label={t("fieldTags")} className="flex max-h-48 flex-wrap gap-1.5 overflow-y-auto">
              {carried.map((tag) => (
                <Button key={tag} type="button" size="sm" variant={value.includes(tag) ? "default" : "outline"} aria-pressed={value.includes(tag)} disabled={busy} className="h-8 px-2.5 text-xs" onClick={() => toggle(tag)}>
                  {tag}
                </Button>
              ))}
            </div>
          )}
          {items ? <TargetNote items={items} /> : null}
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            {t("cancel")}
          </Button>
          <Button type="button" onClick={submit} disabled={busy || value.length === 0}>
            {mode === "add" ? t("bulkAddTagsSave") : t("bulkRemoveTagsSave")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function BulkSharingDialog({ items, onOpenChange, onDone }: BulkDialogProps) {
  const t = useTranslations("artifacts");
  const tr = useTranslations("artifacts.externalRelease");
  // No access mode is preselected: Save does nothing until one is chosen, so
  // opening the dialog and confirming can never change a whole selection.
  const [authMode, setAuthMode] = React.useState<ShareAuthMode | null>(null);
  const [password, setPassword] = React.useState("");
  const [rightsMode, setRightsMode] = React.useState<RightsMode>("private");
  const [rbac, setRbac] = React.useState<ShareRbac>(EMPTY_RBAC);
  const { busy, run } = useBulkRun(onOpenChange, onDone);
  const open = items !== null;

  React.useEffect(() => {
    if (!open) return;
    setAuthMode(null);
    setPassword("");
    setRightsMode("private");
    setRbac(EMPTY_RBAC);
  }, [open]);

  const blocker = authMode ? bulkSharingBlocker({ authMode, rightsMode, rbac }) : null;
  const clearsRelease = authMode ? bulkSharingClearsRelease({ authMode, rightsMode }) : false;
  const incomplete = authMode === null || (authMode === "password" && !password) || blocker !== null;
  const submit = () => items && authMode && !incomplete && void run(() => applySharing(items, { authMode, password, rightsMode, rbac }));

  return (
    <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent className="flex max-h-[85dvh] max-w-lg flex-col">
        <DialogHeader>
          <DialogTitle>{t("bulkSharingTitle")}</DialogTitle>
          <DialogDescription>{t("bulkSharingDescription")}</DialogDescription>
        </DialogHeader>
        <div className="-mx-1 min-h-0 flex-1 space-y-4 overflow-y-auto px-1">
          <div className="space-y-1.5">
            <Label>{t("accessLabel")}</Label>
            <div className="flex flex-wrap gap-2">
              {(["public", "password", "regular"] as ShareAuthMode[]).map((mode) => (
                <Button key={mode} type="button" size="sm" variant={authMode === mode ? "default" : "outline"} aria-pressed={authMode === mode} disabled={busy} onClick={() => setAuthMode(mode)}>
                  {mode === "public" ? t("accessPublicOption") : mode === "password" ? t("accessPasswordOption") : t("accessLoginOption")}
                </Button>
              ))}
            </div>
          </div>
          {authMode === "password" && (
            <div className="space-y-1.5">
              <Label htmlFor="artifact-bulk-share-pw">{t("passwordLabel")}</Label>
              <Input id="artifact-bulk-share-pw" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" disabled={busy} />
              <p className="text-xs text-muted-foreground">{t("bulkSharingPasswordHint")}</p>
            </div>
          )}
          {authMode === "regular" && (
            <div className="space-y-1.5">
              <Label>{t("whoLabel")}</Label>
              <RBACControl
                allowedModes={RIGHTS_MODES}
                initialRightsMode="private"
                initialUsers={[]}
                initialRoles={[]}
                initialTeams={[]}
                modalMode={true}
                subjectLabel="artifact"
                onChange={(mode, users, roles, teams) => {
                  setRightsMode(asRightsMode(mode));
                  setRbac({ users, roles, teams });
                }}
              />
            </div>
          )}
          {blocker && <p className="text-xs text-destructive">{tr("needsTeam")}</p>}
          {/* The selection data does not say which items are released, so the notice shows for every such choice. */}
          {clearsRelease && <p className="text-xs text-muted-foreground">{tr("bulkEnds")}</p>}
          {/* Login + teams leaves a release in place and re-grants it to the chosen teams. */}
          {authMode !== null && !clearsRelease && <p className="text-xs text-muted-foreground">{tr("bulkKeeps")}</p>}
          {items ? <TargetNote items={items} /> : null}
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            {t("cancel")}
          </Button>
          <Button type="button" onClick={submit} disabled={busy || incomplete}>
            {t("bulkSharingSave")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export interface ArtifactBulkActionsProps {
  /** The selected rows that are in view, manageable or not. */
  selected: ArtifactListItem[];
  onClear: () => void;
  /** A run is over: refetch once, drop favourites of deleted artifacts, clear the selection. */
  onDone: (operation: BulkOperation, result: BulkResult) => void;
  /** The archive view offers Unarchive instead of Archive. */
  archiveView: boolean;
  /** A backend without the artifact library: only sharing and delete exist there. */
  legacy: boolean;
  collections: string[];
  tags: string[];
}

export function ArtifactBulkActions({ selected, onClear, onDone, archiveView, legacy, collections, tags }: ArtifactBulkActionsProps) {
  const t = useTranslations("artifacts");
  const [dialog, setDialog] = React.useState<Exclude<BulkOperation, "archive" | "unarchive"> | null>(null);
  // Kept apart from `dialog` so the title does not flip while the dialog closes.
  const [tagMode, setTagMode] = React.useState<"add" | "remove">("add");
  const [running, setRunning] = React.useState(false);
  const targets = manageable(selected).length;
  const none = targets === 0;

  const finish = (operation: BulkOperation) => (result: BulkResult) => {
    toastBulkResult(t, result);
    onDone(operation, result);
  };
  const close = (open: boolean) => {
    if (!open) setDialog(null);
  };
  const archive = async (archived: boolean) => {
    if (running) return;
    setRunning(true);
    try {
      finish(archived ? "archive" : "unarchive")(await setArchived(selected, archived));
    } finally {
      setRunning(false);
    }
  };

  const libraryActions: BulkActionBarAction[] = legacy
    ? []
    : [
        { label: t("bulkMove"), onClick: () => setDialog("collection"), disabled: none || running },
        { label: t("bulkAddTags"), onClick: () => (setTagMode("add"), setDialog("addTags")), disabled: none || running },
        { label: t("bulkRemoveTags"), onClick: () => (setTagMode("remove"), setDialog("removeTags")), disabled: none || running },
        archiveView
          ? { label: t("unarchive"), onClick: () => void archive(false), disabled: none || running }
          : { label: t("archive"), onClick: () => void archive(true), disabled: none || running },
      ];
  const actions: BulkActionBarAction[] = [
    ...libraryActions,
    { label: t("bulkSharing"), onClick: () => setDialog("sharing"), disabled: none || running },
    { label: t("bulkDelete"), onClick: () => setDialog("delete"), destructive: true, disabled: none || running },
  ];

  const itemsFor = (kind: typeof dialog) => (dialog === kind ? selected : null);

  return (
    <>
      <BulkActionBar
        count={selected.length}
        onClear={onClear}
        actions={actions}
        label={targets === selected.length ? undefined : t("bulkSelectedSome", { count: selected.length, manageable: targets })}
      />
      <MoveToCollectionDialog items={itemsFor("collection")} collections={collections} onOpenChange={close} onDone={finish("collection")} />
      <TagsDialog
        items={dialog === "addTags" || dialog === "removeTags" ? selected : null}
        mode={tagMode}
        tags={tags}
        onOpenChange={close}
        onDone={finish(tagMode === "remove" ? "removeTags" : "addTags")}
      />
      <BulkSharingDialog items={itemsFor("sharing")} onOpenChange={close} onDone={finish("sharing")} />
      <ConfirmDialog
        open={dialog === "delete"}
        onOpenChange={close}
        title={t("bulkDeleteTitle", { count: targets })}
        description={
          targets === selected.length
            ? t("bulkDeleteDescription")
            : `${t("bulkDeleteDescription")} ${t("bulkAppliesToSome", { count: targets, selected: selected.length })}`
        }
        confirmLabel={t("deleteConfirm")}
        onConfirm={async () => finish("delete")(await deleteArtifacts(selected))}
      />
    </>
  );
}
