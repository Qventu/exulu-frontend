"use client";

/**
 * The toolbar's sort control. The table has headers for the columns it
 * shows (name, owner, last opened); this menu offers every sort key — also
 * type, last modified and opens, which have no column — and names the one
 * in use, so an order that no header explains is still explained.
 *
 * Choosing a key follows the header cycle (artifact-view.ts nextSort):
 * ascending, descending, back to the delivered order.
 */

import { ChevronsUpDown } from "@/components/icons";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

import { SORT_KEYS, type SortKey, type SortState } from "../artifact-view";

const SORT_LABEL = {
  title: "columnName",
  type: "columnType",
  owner: "columnOwner",
  updatedAt: "columnModified",
  lastOpenedAt: "columnLastOpened",
  opens: "columnOpens",
} as const satisfies Record<SortKey, string>;

/** What an older backend does not record cannot be sorted by. */
const USAGE_KEYS: readonly SortKey[] = ["lastOpenedAt", "opens"];

export interface ArtifactSortMenuProps {
  sort: SortState;
  onSort: (key: SortKey) => void;
  /** A backend without the artifact library: no "Last opened", no "Opens". */
  legacy: boolean;
}

export function ArtifactSortMenu({ sort, onSort, legacy }: ArtifactSortMenuProps) {
  const t = useTranslations("artifacts");
  const keys = legacy ? SORT_KEYS.filter((key) => !USAGE_KEYS.includes(key)) : SORT_KEYS;
  const arrow = sort?.dir === "asc" ? "↑" : "↓";
  // A stored sort the backend cannot serve is not named either.
  const active = sort && keys.includes(sort.key) ? sort.key : null;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="outline" className="h-9 shrink-0 gap-2 px-3 font-normal">
          <ChevronsUpDown aria-hidden="true" className="size-4 text-muted-foreground" />
          <span className="text-muted-foreground">{t("sortMenu")}</span>
          {active ? <span>{`${t(SORT_LABEL[active])} ${arrow}`}</span> : null}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48">
        {keys.map((key) => (
          <DropdownMenuItem key={key} onSelect={() => onSort(key)}>
            {active === key ? `${t(SORT_LABEL[key])} ${arrow}` : t(SORT_LABEL[key])}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
