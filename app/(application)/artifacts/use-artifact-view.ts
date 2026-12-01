"use client";

/**
 * The state behind the Artifacts list: scope, type chips, tag filter and
 * search (per visit), grouping, sort and collapsed sections (per browser,
 * like the knowledge folders). The rules live in artifact-view.ts; this hook
 * only holds the state, persists the three per-browser choices and runs the
 * pipeline.
 */

import * as React from "react";

import {
  buildView,
  DEFAULT_VIEW,
  nextSort,
  occurringTypeChips,
  readCollapsed,
  readStoredView,
  writeCollapsed,
  writeStoredView,
  type GroupBy,
  type Scope,
  type SortKey,
  type StoredView,
  type TypeChip,
  type ViewLabels,
} from "./artifact-view";
import type { ArtifactListItem } from "./items";

const storage = (): Storage | null => {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
};

export function useArtifactView(items: readonly ArtifactListItem[], isFavorite: (name: string) => boolean, labels: ViewLabels) {
  const [scope, setScopeState] = React.useState<Scope>("all");
  const [types, setTypes] = React.useState<TypeChip[]>([]);
  const [tag, setTag] = React.useState<string | null>(null);
  const [search, setSearch] = React.useState("");
  // Defaults on the first render (it must match the server's), the stored
  // choice right after — the same order the knowledge folders read theirs in.
  const [stored, setStored] = React.useState<StoredView>(DEFAULT_VIEW);
  const [collapsed, setCollapsed] = React.useState<Set<string>>(() => new Set());

  React.useEffect(() => {
    setStored(readStoredView(storage()));
    setCollapsed(readCollapsed(storage()));
  }, []);

  const update = React.useCallback((patch: Partial<StoredView>) => {
    setStored((current) => {
      const next = { ...current, ...patch };
      writeStoredView(storage(), next);
      return next;
    });
  }, []);

  const setGroupBy = React.useCallback((groupBy: GroupBy) => update({ groupBy }), [update]);
  const toggleSort = React.useCallback(
    (key: SortKey) =>
      setStored((current) => {
        const next = { ...current, sort: nextSort(current.sort, key) };
        writeStoredView(storage(), next);
        return next;
      }),
    [],
  );

  const toggleCollapsed = React.useCallback((sectionId: string) => {
    setCollapsed((current) => {
      const next = new Set(current);
      if (next.has(sectionId)) next.delete(sectionId);
      else next.add(sectionId);
      writeCollapsed(storage(), next);
      return next;
    });
  }, []);

  const toggleType = React.useCallback(
    (chip: TypeChip) => setTypes((current) => (current.includes(chip) ? current.filter((c) => c !== chip) : [...current, chip])),
    [],
  );

  // A type chip that only exists in another scope would filter everything
  // away with no chip left to release it — entering a scope starts it clean.
  const setScope = React.useCallback((next: Scope) => {
    setScopeState(next);
    setTypes([]);
  }, []);

  const { groupBy, sort } = stored;
  const view = React.useMemo(
    () => buildView(items, { scope, types, tag, search, groupBy, sort }, isFavorite, labels),
    [items, scope, types, tag, search, groupBy, sort, isFavorite, labels],
  );
  const typeChips = React.useMemo(() => occurringTypeChips(items, scope, isFavorite, types), [items, scope, isFavorite, types]);
  /** How many artifacts the current scope's side of the archive holds — the "of n" in the header. */
  const total = React.useMemo(
    () => items.filter((item) => item.archived === (scope === "archive")).length,
    [items, scope],
  );

  return {
    scope,
    setScope,
    types,
    toggleType,
    typeChips,
    tag,
    setTag,
    search,
    setSearch,
    groupBy,
    setGroupBy,
    sort,
    toggleSort,
    collapsed,
    toggleCollapsed,
    rows: view.rows,
    sections: view.sections,
    total,
    /** Nothing narrows the list: the favourite cards may show. */
    unfiltered: scope === "all" && types.length === 0 && tag === null && search.trim() === "",
  };
}
