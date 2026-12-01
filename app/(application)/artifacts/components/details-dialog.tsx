"use client";

/**
 * "Edit details": what an artifact is called and where it sits in the
 * library — display title, description, tags, collection, whether it is a
 * template — and, set apart, its address.
 *
 * The address (`name`) is the share link, so changing it keeps the rename
 * dialog's behaviour this dialog replaced: the new link is shown, the
 * warning that the old one stops working appears as soon as the slug
 * differs, and the caller is told old → new so a favourite follows.
 *
 * Everything is prefilled from the list row (the overview carries all of
 * it), and only what changed is sent. On a backend without the artifact
 * library (`legacy`) the library fields are not offered — the PATCH route
 * there does not know them — and the dialog is the rename it used to be.
 */

import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { sharedArtifactsApi, type UpdateShareInput } from "@/lib/api/shared-artifacts";
import { slugifyShareName } from "@/lib/artifacts/share-name";

import type { ArtifactListItem } from "../items";
import { LibraryFields, type LibraryValue } from "./library-fields";

export interface DetailsForm extends LibraryValue {
  /** The address as typed; slugified before it is compared or sent. */
  name: string;
}

export function detailsFormOf(item: ArtifactListItem): DetailsForm {
  return {
    title: item.title ?? "",
    description: item.description ?? "",
    tags: item.tags,
    collection: item.collection ?? "",
    template: item.type.kind === "template",
    name: item.name,
  };
}

const sameList = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((v, i) => v === b[i]);

/**
 * The PATCH body for a form: only the fields that differ from the row.
 * Emptied text fields are sent as null (the backend clears on "" or null).
 * `legacy` drops every library field.
 */
export function detailsPatch(item: ArtifactListItem, form: DetailsForm, legacy = false): UpdateShareInput {
  const patch: UpdateShareInput = {};
  const slug = slugifyShareName(form.name);
  if (slug && slug !== item.name) patch.name = slug;
  if (legacy) return patch;

  const title = form.title.trim();
  if (title !== (item.title ?? "")) patch.title = title || null;
  const description = form.description.trim();
  if (description !== (item.description ?? "")) patch.description = description || null;
  const collection = form.collection.trim();
  if (collection !== (item.collection ?? "")) patch.collection = collection || null;
  if (!sameList(form.tags, item.tags)) patch.tags = form.tags;
  if (form.template !== (item.type.kind === "template")) patch.kind = form.template ? "template" : null;
  return patch;
}

export interface DetailsDialogProps {
  /** The artifact to edit; null keeps the dialog closed. */
  item: ArtifactListItem | null;
  onOpenChange: (open: boolean) => void;
  /** Called after the backend accepted the change; `renamedTo` is set when the address changed. */
  onSaved: (name: string, renamedTo: string | null) => void;
  collections: string[];
  tags: string[];
  /** A backend without the artifact library: only the address can be edited. */
  legacy?: boolean;
}

export function DetailsDialog({ item, onOpenChange, onSaved, collections, tags, legacy = false }: DetailsDialogProps) {
  const t = useTranslations("artifacts");
  const [form, setForm] = React.useState<DetailsForm | null>(null);
  const [saving, setSaving] = React.useState(false);
  const open = item !== null;
  const itemName = item?.name ?? null;

  // Keyed on the name, not the row object: a background refetch hands the
  // dialog a new object for the same artifact and must not reset the form.
  React.useEffect(() => {
    if (item) setForm(detailsFormOf(item));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- see above
  }, [itemName]);

  const slug = form ? slugifyShareName(form.name) : "";
  const patch = item && form ? detailsPatch(item, form, legacy) : {};
  const unchanged = Object.keys(patch).length === 0;
  const renaming = patch.name !== undefined;
  const origin = typeof window !== "undefined" ? window.location.origin : "";

  const save = async () => {
    if (!item || !form || !slug || unchanged || saving) return;
    setSaving(true);
    try {
      const result = await sharedArtifactsApi.update(item.name, patch);
      const renamedTo = renaming ? result.name : null;
      toast.success(renamedTo ? t("renamed", { name: renamedTo }) : t("detailsSaved"));
      onSaved(item.name, renamedTo);
      onOpenChange(false);
    } catch (err) {
      toast.error(t("detailsFailed"), { description: err instanceof Error ? err.message : undefined });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !saving && onOpenChange(next)}>
      <DialogContent className="flex max-h-[85dvh] max-w-lg flex-col">
        <DialogHeader>
          <DialogTitle>{t("detailsTitle")}</DialogTitle>
          <DialogDescription>{t("detailsDescription")}</DialogDescription>
        </DialogHeader>

        {form ? (
          <form
            className="-mx-1 min-h-0 flex-1 space-y-4 overflow-y-auto px-1"
            onSubmit={(e) => {
              e.preventDefault();
              void save();
            }}
          >
            {!legacy && (
              <LibraryFields
                idPrefix="artifact-details"
                value={form}
                onChange={(next) => setForm({ ...form, ...next })}
                titlePlaceholder={item?.name}
                collections={collections}
                tags={tags}
                disabled={saving}
              />
            )}

            <div className="space-y-1.5">
              <Label htmlFor="artifact-details-name">{t("renameLabel")}</Label>
              <Input id="artifact-details-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} autoComplete="off" spellCheck={false} disabled={saving} />
              {renaming ? (
                <p className="text-xs text-warning" role="note">
                  {t("renameHint", { url: `${origin}/artifacts/${slug}` })}
                </p>
              ) : (
                <p className="break-all text-xs text-muted-foreground">{t("nameHint", { url: `${origin}/artifacts/${slug || "…"}` })}</p>
              )}
            </div>
          </form>
        ) : null}

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
            {t("cancel")}
          </Button>
          <Button type="button" onClick={() => void save()} disabled={saving || !slug || unchanged}>
            {t("detailsSave")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
