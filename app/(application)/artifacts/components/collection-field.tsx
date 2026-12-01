"use client";

/**
 * CollectionField — the ONE collection an artifact sits in: free text, with
 * the names already in use offered underneath as one-tap choices. A
 * collection is nothing but its name on the rows that carry it, so typing a
 * new name creates it and emptying the field ungroups the artifact.
 */

import { useTranslations } from "next-intl";
import * as React from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export const MAX_COLLECTION_LENGTH = 80;

export interface CollectionFieldProps {
  id: string;
  value: string;
  onChange: (next: string) => void;
  /** Collection names already in use. */
  collections: string[];
  disabled?: boolean;
  autoFocus?: boolean;
}

export function CollectionField({ id, value, onChange, collections, disabled = false, autoFocus = false }: CollectionFieldProps) {
  const t = useTranslations("artifacts");
  const current = value.trim();
  return (
    <div className="space-y-2">
      <Input
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        maxLength={MAX_COLLECTION_LENGTH}
        placeholder={t("collectionPlaceholder")}
        autoComplete="off"
        autoFocus={autoFocus}
        disabled={disabled}
      />
      {collections.length > 0 ? (
        <div role="group" aria-label={t("collectionExisting")} className="flex max-h-28 flex-wrap gap-1.5 overflow-y-auto">
          {collections.map((name) => (
            <Button key={name} type="button" size="sm" variant={current === name ? "default" : "outline"} aria-pressed={current === name} disabled={disabled} className="h-7 max-w-full px-2 text-xs" onClick={() => onChange(name)}>
              <span className="truncate">{name}</span>
            </Button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
