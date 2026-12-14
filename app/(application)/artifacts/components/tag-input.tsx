"use client";

/**
 * TagInput — the tags of an artifact: pick one that is already in use, or
 * type a new one. The same interaction as the skills tag picker
 * (skills/components/skill-tags-input.tsx), kept local because features do
 * not import from each other. Tags are lower-cased and trimmed on the way in
 * — the backend normalises the same way — and capped where the backend
 * would answer 400 (10 tags, 40 characters each).
 */

import { ChevronsUpDown, Plus, X } from "@/components/icons";
import { useTranslations } from "next-intl";
import * as React from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

export const MAX_TAGS = 10;
export const MAX_TAG_LENGTH = 40;

const normalize = (tag: string) => tag.trim().toLowerCase();

export interface TagInputProps {
  id?: string;
  value: string[];
  onChange: (next: string[]) => void;
  /** Tags already in use on other artifacts. */
  suggestions: string[];
  disabled?: boolean;
  /** No cap on the number of tags — the bulk "add tags" dialog adds to lists of different lengths. */
  unlimited?: boolean;
}

export function TagInput({ id, value, onChange, suggestions, disabled = false, unlimited = false }: TagInputProps) {
  const t = useTranslations("artifacts");
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState("");

  const typed = normalize(query).slice(0, MAX_TAG_LENGTH);
  const full = !unlimited && value.length >= MAX_TAGS;
  const isNew = typed.length > 0 && !suggestions.some((tag) => normalize(tag) === typed) && !value.includes(typed);
  const matching = suggestions.filter((tag) => normalize(tag).includes(typed) && !value.includes(normalize(tag)));

  const add = (tag: string) => {
    const next = normalize(tag).slice(0, MAX_TAG_LENGTH);
    if (!next || value.includes(next) || full) return;
    onChange([...value, next]);
    setQuery("");
  };

  return (
    <div className="space-y-2">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button id={id} type="button" variant="outline" role="combobox" aria-expanded={open} disabled={disabled || full} className="w-full justify-between font-normal">
            <span className="truncate text-muted-foreground">{full ? t("tagsLimit", { max: MAX_TAGS }) : t("tagsPlaceholder")}</span>
            <ChevronsUpDown aria-hidden="true" className="ml-2 size-4 shrink-0 opacity-50" />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-[--radix-popover-trigger-width] p-0" align="start">
          <Command shouldFilter={false}>
            <CommandInput placeholder={t("tagsSearchPlaceholder")} value={query} onValueChange={setQuery} />
            <CommandList>
              {isNew ? (
                <CommandGroup>
                  <CommandItem value={`__create__${typed}`} onSelect={() => add(typed)} className="cursor-pointer">
                    <Plus aria-hidden="true" className="mr-2 size-4" />
                    <span className="truncate">{t("tagsCreateOption", { tag: typed })}</span>
                  </CommandItem>
                </CommandGroup>
              ) : null}
              {matching.length > 0 ? (
                <CommandGroup heading={t("tagsExistingHeading")}>
                  {matching.map((tag) => (
                    <CommandItem key={tag} value={tag} onSelect={() => add(tag)} className="cursor-pointer">
                      <span className="truncate">{tag}</span>
                    </CommandItem>
                  ))}
                </CommandGroup>
              ) : null}
              {!isNew && matching.length === 0 ? <CommandEmpty>{typed ? t("tagsNoMatch") : t("tagsEmpty")}</CommandEmpty> : null}
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>

      {value.length > 0 ? (
        <ul className="flex flex-wrap gap-1.5">
          {value.map((tag) => (
            <li key={tag}>
              <Badge variant="secondary" className="gap-1 text-xs">
                <span>{tag}</span>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => onChange(value.filter((v) => v !== tag))}
                  className="ml-0.5 inline-flex size-4 items-center justify-center rounded hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  aria-label={t("tagsRemove", { tag })}
                >
                  <X aria-hidden="true" className="size-3" />
                </button>
              </Badge>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
