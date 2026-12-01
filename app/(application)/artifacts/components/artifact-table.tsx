"use client";

/**
 * The Artifacts table: sortable headers, a checkbox column, and the rows
 * under collapsible section headings (collection, type or owner — or none).
 *
 * One <table> for everything, a <tbody> per section, so the columns line up
 * across sections. A section heading is only drawn when there is something
 * to tell apart: a list whose only section is the catch-all ("Ungrouped")
 * reads as a plain list.
 *
 * Responsive (design/responsive.md): below `md` the table keeps the star,
 * the artifact and its actions — type and access fold into the second line,
 * everything else is in the row detail. Selection and bulk actions are
 * `md`+ only; the secondary columns (owner, last opened, opens) appear from
 * `lg`, access from `xl`.
 */

import { ArrowDown, ArrowUp, ChevronDown, ChevronsUpDown } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";

import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Table, TableBody, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";

import { isStale, ownerLabel, type ArtifactSection, type SortKey, type SortState, type ViewLabels } from "../artifact-view";
import { ArtifactRow, type ArtifactRowActions } from "./artifact-row";

export interface ArtifactTableProps {
  sections: ArtifactSection[];
  /** Collapsed section ids (ArtifactSection.id). */
  collapsed: ReadonlySet<string>;
  onToggleSection: (sectionId: string) => void;
  sort: SortState;
  onSort: (key: SortKey) => void;
  labels: ViewLabels;
  /** A backend without the artifact library: no usage columns. */
  legacy: boolean;
  /** "Now" for the 90-day rule, fixed by the page so every row agrees. */
  now: Date;
  activeTag: string | null;
  canFavorite: boolean;
  isFavorite: (name: string) => boolean;
  onToggleFavorite: (name: string) => void;
  /** Selected share names. */
  selected: ReadonlySet<string>;
  onSelect: (name: string, checked: boolean) => void;
  /** Select or clear every row in view (collapsed sections included). */
  onSelectAll: (checked: boolean) => void;
  actions: ArtifactRowActions;
}

function SortHeader({ label, sortKey, sort, onSort, className, align = "left" }: { label: string; sortKey: SortKey; sort: SortState; onSort: (key: SortKey) => void; className?: string; align?: "left" | "right" }) {
  const t = useTranslations("artifacts");
  const active = sort?.key === sortKey ? sort.dir : null;
  const Icon = active === "asc" ? ArrowUp : active === "desc" ? ArrowDown : ChevronsUpDown;
  return (
    <TableHead aria-sort={active === "asc" ? "ascending" : active === "desc" ? "descending" : "none"} className={className}>
      <button
        type="button"
        onClick={() => onSort(sortKey)}
        title={t("sortBy", { column: label })}
        className={cn(
          "-mx-1 inline-flex max-w-full items-center gap-1 rounded-sm px-1 py-1 text-left transition-colors hover:text-foreground",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          active && "text-foreground",
          align === "right" && "flex-row-reverse",
        )}
      >
        <span className="truncate">{label}</span>
        <Icon aria-hidden="true" className={cn("size-3.5 shrink-0", !active && "opacity-50")} />
      </button>
    </TableHead>
  );
}

export function ArtifactTable({ sections, collapsed, onToggleSection, sort, onSort, labels, legacy, now, activeTag, canFavorite, isFavorite, onToggleFavorite, selected, onSelect, onSelectAll, actions }: ArtifactTableProps) {
  const t = useTranslations("artifacts");
  const columns = legacy ? 8 : 10;
  const total = sections.reduce((sum, section) => sum + section.rows.length, 0);
  const chosen = sections.reduce((sum, section) => sum + section.rows.filter((row) => selected.has(row.name)).length, 0);
  const allSelected = total > 0 && chosen === total;
  // Headings only when they tell sections apart (see the file comment).
  const showHeadings = sections.length > 1 || (sections.length === 1 && sections[0]!.label !== "" && !sections[0]!.fallback);

  return (
    <div className="overflow-hidden rounded-lg border">
      <Table className="table-fixed">
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className="hidden w-10 pr-0 md:table-cell">
              <Checkbox
                checked={allSelected ? true : chosen > 0 ? "indeterminate" : false}
                onCheckedChange={(checked) => onSelectAll(checked === true)}
                aria-label={t("selectAllInView")}
              />
            </TableHead>
            <TableHead className="w-12 px-1 md:w-11 md:px-2">
              <span className="sr-only">{t("favorite")}</span>
            </TableHead>
            <SortHeader label={t("columnName")} sortKey="title" sort={sort} onSort={onSort} className="pl-1" />
            <SortHeader label={t("columnType")} sortKey="type" sort={sort} onSort={onSort} className="hidden w-28 md:table-cell" />
            <SortHeader label={t("columnOwner")} sortKey="owner" sort={sort} onSort={onSort} className="hidden w-32 lg:table-cell" />
            <SortHeader label={t("columnModified")} sortKey="updatedAt" sort={sort} onSort={onSort} className="hidden w-36 md:table-cell" />
            {!legacy && (
              <>
                <SortHeader label={t("columnLastOpened")} sortKey="lastOpenedAt" sort={sort} onSort={onSort} className="hidden w-32 lg:table-cell" />
                <SortHeader label={t("columnOpens")} sortKey="opens" sort={sort} onSort={onSort} align="right" className="hidden w-28 text-right lg:table-cell" />
              </>
            )}
            <TableHead className="hidden w-40 xl:table-cell">{t("columnAccess")}</TableHead>
            <TableHead className="w-24 pl-0 text-right md:w-32">
              <span className="sr-only">{t("columnActions")}</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        {sections.map((section, index) => {
          const isCollapsed = showHeadings && collapsed.has(section.id);
          const last = index === sections.length - 1;
          return (
            <TableBody key={section.id} className={cn(!last && "[&_tr:last-child]:border-b")}>
              {showHeadings ? (
                <TableRow className="bg-muted/40 hover:bg-muted/40">
                  <th scope="rowgroup" colSpan={columns} className="px-2 py-1 text-left font-normal">
                    <button
                      type="button"
                      onClick={() => onToggleSection(section.id)}
                      aria-expanded={!isCollapsed}
                      className="flex min-h-8 w-full min-w-0 items-center gap-2 rounded-md px-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring max-md:min-h-11"
                    >
                      <ChevronDown aria-hidden="true" className={cn("size-4 shrink-0 text-muted-foreground transition-transform duration-200 ease-in-out motion-reduce:transition-none", isCollapsed && "-rotate-90")} />
                      <span className={cn("truncate text-sm font-medium", section.fallback ? "text-muted-foreground" : "text-foreground")}>{section.label}</span>
                      <Badge variant="secondary" aria-hidden="true" className="shrink-0 px-1.5 font-normal tabular-nums">
                        {section.rows.length}
                      </Badge>
                      <span className="sr-only">{t("sectionCount", { count: section.rows.length })}</span>
                    </button>
                  </th>
                </TableRow>
              ) : null}
              {isCollapsed
                ? null
                : section.rows.map((item) => (
                    <ArtifactRow
                      key={item.id}
                      item={item}
                      columns={columns}
                      legacy={legacy}
                      stale={isStale(item, now)}
                      owner={ownerLabel(item, labels)}
                      activeTag={activeTag}
                      canFavorite={canFavorite}
                      favorite={isFavorite(item.name)}
                      onToggleFavorite={() => onToggleFavorite(item.name)}
                      selected={selected.has(item.name)}
                      onSelect={(checked) => onSelect(item.name, checked)}
                      actions={actions}
                    />
                  ))}
            </TableBody>
          );
        })}
      </Table>
    </div>
  );
}
