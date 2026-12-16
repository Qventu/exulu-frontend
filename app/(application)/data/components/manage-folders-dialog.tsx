"use client";

import { Folder, Trash2 } from "@/components/icons";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";

import { ContextIcon } from "@/components/primitives/context-icon/context-icon";
import {
  ContextIconPicker,
  type ContextIconPickerLabels,
} from "@/components/primitives/context-icon/context-icon-picker";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Folder as FolderData } from "@/lib/knowledge/folders";

/** The editable half of a folder — what a row's draft and a create submit. */
interface FolderDraft {
  name: string;
  description: string;
  icon: string | null;
  /** Kept as typed so the field can be emptied; parsed on submit. */
  sortOrder: string;
}

/** Copy both forms hand down: the icon picker's, plus the field labels. */
type FolderFieldLabels = ContextIconPickerLabels & {
  name: string;
  namePlaceholder: string;
  description: string;
  descriptionPlaceholder: string;
  sortOrder: string;
};

/** One place for the copy the editor rows and the create form both need. */
function useFolderFieldLabels(): FolderFieldLabels {
  const t = useTranslations("knowledge");
  return {
    title: t("library.iconPicker.title"),
    searchPlaceholder: t("library.iconPicker.searchPlaceholder"),
    reset: t("library.iconPicker.reset"),
    noResults: t("library.iconPicker.noResults"),
    name: t("library.folders.name"),
    namePlaceholder: t("library.folders.namePlaceholder"),
    description: t("library.folders.description"),
    descriptionPlaceholder: t("library.folders.descriptionPlaceholder"),
    sortOrder: t("library.folders.sortOrder"),
  };
}

export interface ManageFoldersDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  folder?: FolderData;
  location: string;
  onCreate: (input: {
    name: string;
    description?: string;
    icon?: string | null;
    sort_order?: number;
  }) => Promise<void>;
  onUpdate: (
    id: string,
    input: Partial<{
      name: string;
      description: string;
      icon: string | null;
      sort_order: number;
    }>,
  ) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

/** Trimmed name + parsed sort order; `null` when the name is empty. */
function toInput(draft: FolderDraft): {
  name: string;
  description: string;
  icon: string | null;
  sort_order: number;
} | null {
  const name = draft.name.trim();
  if (!name) return null;
  const sortOrder = Number(draft.sortOrder);
  return {
    name,
    description: draft.description.trim(),
    icon: draft.icon,
    sort_order: Number.isFinite(sortOrder) ? sortOrder : 0,
  };
}

/** Shared layout for one folder's icon tile and its three fields. */
function FolderFields({
  draft,
  onChange,
  iconLabel,
  labels,
  idPrefix,
  optionsLabel,
}: {
  draft: FolderDraft;
  onChange: (next: FolderDraft) => void;
  /** Accessible name of the icon-picker trigger (the glyph is the only text). */
  iconLabel: string;
  labels: FolderFieldLabels;
  /** Unique per form, so every field's visible label is wired to its input. */
  idPrefix: string;
  optionsLabel: string;
}) {
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-end gap-2">
        <ContextIconPicker
          value={draft.icon}
          onSelect={(icon) => onChange({ ...draft, icon })}
          labels={labels}
        >
          <button
            type="button"
            aria-label={iconLabel}
            className="flex size-10 shrink-0 items-center justify-center rounded-md bg-muted/60 p-2 transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {draft.icon ? (
              <ContextIcon name={draft.icon} className="size-full" />
            ) : (
              <Folder className="size-5 fill-primary/15 text-primary" />
            )}
          </button>
        </ContextIconPicker>

        <div className="min-w-32 flex-1 space-y-1">
          <Label
            htmlFor={`${idPrefix}-name`}
            className="text-xs text-muted-foreground"
          >
            {labels.name}
          </Label>
          <Input
            autoFocus
            id={`${idPrefix}-name`}
            value={draft.name}
            onChange={(event) =>
              onChange({ ...draft, name: event.target.value })
            }
            placeholder={labels.namePlaceholder}
          />
        </div>
      </div>
      <details className="pt-2">
        <summary className="cursor-pointer text-sm text-muted-foreground">
          {optionsLabel}
        </summary>
        <div className="mt-3 flex items-end gap-3">
          <div className="order-last w-24 space-y-1">
            <Label
              htmlFor={`${idPrefix}-sort`}
              className="text-xs text-muted-foreground"
            >
              {labels.sortOrder}
            </Label>
            <Input
              id={`${idPrefix}-sort`}
              type="number"
              inputMode="numeric"
              value={draft.sortOrder}
              onChange={(event) =>
                onChange({ ...draft, sortOrder: event.target.value })
              }
            />
          </div>
          <div className="min-w-0 flex-1 space-y-1">
            <Label
              htmlFor={`${idPrefix}-description`}
              className="text-xs text-muted-foreground"
            >
              {labels.description}
            </Label>
            <Input
              id={`${idPrefix}-description`}
              value={draft.description}
              onChange={(event) =>
                onChange({ ...draft, description: event.target.value })
              }
              placeholder={labels.descriptionPlaceholder}
            />
          </div>
        </div>
      </details>
    </div>
  );
}

export function ManageFoldersDialog({
  open,
  onOpenChange,
  folder,
  location,
  onCreate,
  onUpdate,
  onDelete,
}: ManageFoldersDialogProps) {
  const t = useTranslations("knowledge.library.folders");
  const labels = useFolderFieldLabels();
  const [draft, setDraft] = React.useState<FolderDraft>({
    name: folder?.name ?? "",
    description: folder?.description ?? "",
    icon: folder?.icon ?? null,
    sortOrder: String(folder?.sort_order ?? 0),
  });
  const [confirming, setConfirming] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const input = toInput(draft);
  const dirty =
    input &&
    (!folder ||
      input.name !== folder.name ||
      input.description !== (folder.description ?? "") ||
      input.icon !== (folder.icon ?? null) ||
      input.sort_order !== (folder.sort_order ?? 0));
  const title = folder ? t("edit") : t("newTitle");
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || !input || !dirty || confirming) return;
    setBusy(true);
    try {
      if (folder) await onUpdate(folder.id, input);
      else await onCreate(input);
      onOpenChange(false);
    } catch {
      toast.error(folder ? t("saveError") : t("createError"));
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    if (!folder || busy) return;
    setBusy(true);
    try {
      await onDelete(folder.id);
      onOpenChange(false);
    } catch {
      toast.error(t("deleteError"));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (!busy) onOpenChange(v);
      }}
    >
      <DialogContent className="max-h-[85dvh] overflow-y-auto rounded-2xl sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription className="break-words">
            {location}
          </DialogDescription>
        </DialogHeader>
        <form aria-label={title} className="space-y-5" onSubmit={submit}>
          <FolderFields
            draft={draft}
            onChange={setDraft}
            labels={labels}
            idPrefix="knowledge-folder"
            optionsLabel={t("options")}
            iconLabel={
              folder ? t("setIcon", { name: folder.name }) : t("newIcon")
            }
          />
          {confirming ? (
            <p className="text-sm">{t("deleteConfirm")}</p>
          ) : (
            <p className="text-xs text-muted-foreground">{t("shared")}</p>
          )}
          <div className="flex flex-wrap items-center justify-end gap-2">
            {folder && !confirming && (
              <Button
                type="button"
                className="mr-auto text-destructive"
                variant="ghost"
                disabled={busy}
                onClick={() => setConfirming(true)}
              >
                <Trash2 className="mr-1.5 size-4" />
                {t("delete")}
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() =>
                confirming ? setConfirming(false) : onOpenChange(false)
              }
            >
              {t("cancel")}
            </Button>
            {confirming ? (
              <Button
                type="button"
                variant="destructive"
                disabled={busy}
                onClick={remove}
              >
                {t("delete")}
              </Button>
            ) : (
              <Button type="submit" disabled={!dirty || busy}>
                {folder ? t("save") : t("create")}
              </Button>
            )}
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
