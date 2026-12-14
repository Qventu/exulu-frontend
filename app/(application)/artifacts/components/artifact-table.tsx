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
 * Column visibility follows the space left by the sidebar (artifact-table.css).
 */

import "./artifact-table.css";
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { ArrowDown, ArrowUp, ChevronDown, ChevronsUpDown } from "@/components/icons";
import { useTranslations } from "next-intl";
import * as React from "react";

import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Table, TableBody, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";

import { isStale, ownerLabel, type ArtifactSection, type SortKey, type SortState, type ViewLabels } from "../artifact-view";
import { ArtifactRow, type ArtifactRowActions } from "./artifact-row";

const sortLabels = {
  title:"columnName", type:"columnType", owner:"columnOwner",
  updatedAt:"columnModified", lastOpenedAt:"columnLastOpened", opens:"columnOpens"
} as const;
const sortKeys = Object.keys(sortLabels) as SortKey[];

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
        <span className="whitespace-normal break-words leading-tight">{label}</span>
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
    <div className="imp-library overflow-hidden rounded-lg border">
      <div className="compact-sort flex justify-end border-b px-3">
        <DropdownMenu>
          <DropdownMenuTrigger className="inline-flex min-h-11 items-center gap-2 text-sm text-muted-foreground">
            <ChevronsUpDown className="size-4" aria-hidden="true" />
            {t("sortMenu")}
            {sort && <span>{t(sortLabels[sort.key])} {sort.dir==="asc"?"↑":"↓"}</span>}
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {sortKeys.filter(key=> !legacy || (key !== "opens" && key !== "lastOpenedAt")).map(key=>(
              <DropdownMenuItem key={key} onSelect={()=>onSort(key)}>
                {t(sortLabels[key])} {sort?.key===key && (sort.dir==="asc"?"↑":"↓")}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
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
            {/* Give the title all remaining width. Group and detail colSpans otherwise
                split it with empty columns when the container hides metadata. */}
            <SortHeader label={t("columnName")} sortKey="title" sort={sort} onSort={onSort} className="w-full pl-1" />
            <SortHeader label={t("columnType")} sortKey="type" sort={sort} onSort={onSort} className="library-type w-28" />
            <SortHeader label={t("columnOwner")} sortKey="owner" sort={sort} onSort={onSort} className="library-owner w-32" />
            <SortHeader label={t("columnModified")} sortKey="updatedAt" sort={sort} onSort={onSort} className="library-date w-40" />
            {!legacy && (
              <>
                <SortHeader label={t("columnLastOpened")} sortKey="lastOpenedAt" sort={sort} onSort={onSort} className="library-usage w-32" />
                <SortHeader label={t("columnOpens")} sortKey="opens" sort={sort} onSort={onSort} align="right" className="library-usage w-28 text-right" />
              </>
            )}
            <TableHead className="library-access w-40">{t("columnAccess")}</TableHead>
            <TableHead className="w-24 pl-0 text-right md:w-36">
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
