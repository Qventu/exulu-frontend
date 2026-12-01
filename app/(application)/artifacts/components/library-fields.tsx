"use client";

/**
 * The library fields of an artifact as one controlled block — display title,
 * description, tags, collection and the "this is a template" switch — shared
 * by "Edit details" and "New artifact".
 */

import { useTranslations } from "next-intl";
import * as React from "react";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";

import { CollectionField } from "./collection-field";
import { TagInput } from "./tag-input";

export const MAX_TITLE_LENGTH = 120;
export const MAX_DESCRIPTION_LENGTH = 500;

export interface LibraryValue {
  title: string;
  description: string;
  tags: string[];
  collection: string;
  template: boolean;
}

export const EMPTY_LIBRARY: LibraryValue = { title: "", description: "", tags: [], collection: "", template: false };

export interface LibraryFieldsProps {
  /** Prefix for the field ids — two dialogs may be mounted at once. */
  idPrefix: string;
  value: LibraryValue;
  onChange: (next: LibraryValue) => void;
  /** Shown in the empty title field: what the row shows when no title is given. */
  titlePlaceholder?: string;
  collections: string[];
  tags: string[];
  disabled?: boolean;
}

export function LibraryFields({ idPrefix, value, onChange, titlePlaceholder, collections, tags, disabled = false }: LibraryFieldsProps) {
  const t = useTranslations("artifacts");
  const set = (patch: Partial<LibraryValue>) => onChange({ ...value, ...patch });
  const id = (field: string) => `${idPrefix}-${field}`;

  return (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <Label htmlFor={id("title")}>{t("fieldTitle")}</Label>
        <Input id={id("title")} value={value.title} onChange={(e) => set({ title: e.target.value })} maxLength={MAX_TITLE_LENGTH} placeholder={titlePlaceholder} autoComplete="off" disabled={disabled} />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor={id("description")}>{t("fieldDescription")}</Label>
        <Textarea id={id("description")} value={value.description} onChange={(e) => set({ description: e.target.value })} maxLength={MAX_DESCRIPTION_LENGTH} rows={2} placeholder={t("fieldDescriptionPlaceholder")} disabled={disabled} />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor={id("tags")}>{t("fieldTags")}</Label>
          <TagInput id={id("tags")} value={value.tags} onChange={(next) => set({ tags: next })} suggestions={tags} disabled={disabled} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={id("collection")}>{t("fieldCollection")}</Label>
          <CollectionField id={id("collection")} value={value.collection} onChange={(collection) => set({ collection })} collections={collections} disabled={disabled} />
        </div>
      </div>

      <div className="flex items-start justify-between gap-4 rounded-md border px-3 py-2.5">
        <div className="space-y-0.5">
          <Label htmlFor={id("template")}>{t("fieldTemplate")}</Label>
          <p className="text-xs text-muted-foreground">{t("fieldTemplateHint")}</p>
        </div>
        <Switch id={id("template")} checked={value.template} onCheckedChange={(template) => set({ template })} disabled={disabled} />
      </div>
    </div>
  );
}
