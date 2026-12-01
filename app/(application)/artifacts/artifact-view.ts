/**
 * The Artifacts list as a function of its inputs: which rows a view shows,
 * in what order, under which headings. Pure — no React, no storage, no
 * clock of its own (`now` is passed in) — so every rule here is unit-tested
 * (artifact-view.test.ts). The hook that holds the state and persists the
 * per-browser choices is use-artifact-view.ts.
 */

import type { ArtifactKind } from "@/lib/artifacts/artifact-type";

import type { ArtifactListItem } from "./items";

/** Whose artifacts: the first chip row. "archive" is its own view — archived rows appear nowhere else. */
export type Scope = "all" | "favorites" | "mine" | "shared" | "archive";

/** The type chips. Text, data and plain files share "other": three chips nobody would press. */
export type TypeChip = "app" | "template" | "document" | "sheet" | "slides" | "pdf" | "image" | "other";

export const TYPE_CHIPS: readonly TypeChip[] = ["app", "template", "document", "sheet", "slides", "pdf", "image", "other"];

export type GroupBy = "collection" | "type" | "owner" | "none";
export const GROUP_BYS: readonly GroupBy[] = ["collection", "type", "owner", "none"];

export type SortKey = "title" | "type" | "owner" | "updatedAt" | "lastOpenedAt" | "opens";
export const SORT_KEYS: readonly SortKey[] = ["title", "type", "owner", "updatedAt", "lastOpenedAt", "opens"];

/** null = the order the backend delivers: newest first. */
export type SortState = { key: SortKey; dir: "asc" | "desc" } | null;

export interface ViewFilter {
  scope: Scope;
  /** Empty = every type. Several = any of them. */
  types: readonly TypeChip[];
  /** A tag clicked in a row; null = no tag filter. */
  tag: string | null;
  search: string;
}

/** An artifact nobody opened for this long is marked, so a list of 200 shows what can be archived. */
export const STALE_AFTER_DAYS = 90;
const DAY_MS = 86_400_000;

const CHIP_BY_KIND: Record<ArtifactKind, TypeChip> = {
  app: "app",
  template: "template",
  document: "document",
  sheet: "sheet",
  slides: "slides",
  pdf: "pdf",
  image: "image",
  text: "other",
  data: "other",
  file: "other",
};

export function typeChipOf(item: Pick<ArtifactListItem, "type">): TypeChip {
  return CHIP_BY_KIND[item.type.kind];
}

/**
 * Not opened for 90+ days — or never opened and published 90+ days ago.
 * Never for an archived artifact (it is already put away) and never when the
 * backend does not record opens at all (`opens30d === null`, the GraphQL
 * fallback): "never opened" would be a claim about data that does not exist.
 */
export function isStale(
  item: Pick<ArtifactListItem, "lastOpenedAt" | "createdAt" | "archived" | "opens30d">,
  now: Date,
): boolean {
  if (item.archived || item.opens30d === null) return false;
  const reference = new Date(item.lastOpenedAt ?? item.createdAt).getTime();
  if (Number.isNaN(reference)) return false;
  return now.getTime() - reference >= STALE_AFTER_DAYS * DAY_MS;
}

/** Title, slug, file name, description, tags, collection and the owner's name — one lower-cased haystack. */
export function searchText(item: ArtifactListItem): string {
  return [item.title, item.name, item.filename, item.description, item.collection, item.owner?.name, ...item.tags]
    .filter((part): part is string => typeof part === "string" && part !== "")
    .join("\n")
    .toLowerCase();
}

/** Every whitespace-separated term has to occur somewhere; "pitch excel" finds a template tagged excel in the Pitch collection. */
export function matchesSearch(item: ArtifactListItem, query: string): boolean {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (terms.length === 0) return true;
  const haystack = searchText(item);
  return terms.every((term) => haystack.includes(term));
}

/** Archived rows live in the Archive view and nowhere else; that view shows nothing but them. */
export function inScope(item: ArtifactListItem, scope: Scope, isFavorite: (name: string) => boolean): boolean {
  if (scope === "archive") return item.archived;
  if (item.archived) return false;
  if (scope === "favorites") return isFavorite(item.name);
  if (scope === "mine") return item.mine;
  if (scope === "shared") return !item.mine;
  return true;
}

export function filterArtifacts(
  items: readonly ArtifactListItem[],
  filter: ViewFilter,
  isFavorite: (name: string) => boolean,
): ArtifactListItem[] {
  return items.filter((item) => {
    if (!inScope(item, filter.scope, isFavorite)) return false;
    if (filter.types.length > 0 && !filter.types.includes(typeChipOf(item))) return false;
    if (filter.tag !== null && !item.tags.includes(filter.tag)) return false;
    return matchesSearch(item, filter.search);
  });
}

/**
 * The type chips worth offering: the kinds that occur among the rows of the
 * current scope (before the type filter itself — otherwise pressing one chip
 * would remove all the others), in the fixed chip order. A pressed chip
 * stays even when its last row left, so it can always be released.
 */
export function occurringTypeChips(
  items: readonly ArtifactListItem[],
  scope: Scope,
  isFavorite: (name: string) => boolean,
  pressed: readonly TypeChip[] = [],
): TypeChip[] {
  const seen = new Set<TypeChip>(pressed);
  for (const item of items) if (inScope(item, scope, isFavorite)) seen.add(typeChipOf(item));
  return TYPE_CHIPS.filter((chip) => seen.has(chip));
}

export interface ViewLabels {
  /** The viewer's own name in the owner column and group ("You"). */
  you: string;
  /** Owner unknown — no creator on the row, or a name the backend did not resolve. */
  unknownOwner: string;
  /** The heading for artifacts without a collection. */
  ungrouped: string;
  /** The label of a type chip — sorting and grouping by type follow what the user reads. */
  type: (chip: TypeChip) => string;
  /** The badge label of an artifact's kind. */
  kind: (item: ArtifactListItem) => string;
}

/** What the owner cell shows: "You" for the viewer's own, the resolved name, or the unknown label. */
export function ownerLabel(item: ArtifactListItem, labels: Pick<ViewLabels, "you" | "unknownOwner">): string {
  if (item.mine) return labels.you;
  return item.owner?.name ?? labels.unknownOwner;
}

const collator = new Intl.Collator(undefined, { sensitivity: "base", numeric: true });
const time = (iso: string | null): number | null => {
  if (!iso) return null;
  const value = new Date(iso).getTime();
  return Number.isNaN(value) ? null : value;
};

/**
 * Sorted copy. Stable, and missing values (never opened, opens unknown)
 * always sort last — in either direction, so "Last opened ↑" does not open
 * with a page of rows that have no date at all.
 */
export function sortArtifacts(items: readonly ArtifactListItem[], sort: SortState, labels: ViewLabels): ArtifactListItem[] {
  if (!sort) return [...items];
  const factor = sort.dir === "asc" ? 1 : -1;
  const text = (pick: (item: ArtifactListItem) => string) => (a: ArtifactListItem, b: ArtifactListItem) =>
    factor * collator.compare(pick(a), pick(b));
  const number = (pick: (item: ArtifactListItem) => number | null) => (a: ArtifactListItem, b: ArtifactListItem) => {
    const x = pick(a);
    const y = pick(b);
    if (x === null && y === null) return 0;
    if (x === null) return 1;
    if (y === null) return -1;
    return factor * (x - y);
  };
  const compare: Record<SortKey, (a: ArtifactListItem, b: ArtifactListItem) => number> = {
    title: text((item) => item.displayTitle),
    type: text((item) => labels.kind(item)),
    owner: text((item) => ownerLabel(item, labels)),
    updatedAt: number((item) => time(item.updatedAt)),
    lastOpenedAt: number((item) => time(item.lastOpenedAt)),
    opens: number((item) => item.opens30d),
  };
  return items
    .map((item, index) => ({ item, index }))
    .sort((a, b) => compare[sort.key](a.item, b.item) || a.index - b.index)
    .map(({ item }) => item);
}

/** Clicking a header: ascending, then descending, then back to the delivered order. */
export function nextSort(current: SortState, key: SortKey): SortState {
  if (!current || current.key !== key) return { key, dir: "asc" };
  if (current.dir === "asc") return { key, dir: "desc" };
  return null;
}

export interface ArtifactSection {
  /** Stable per grouping — the key the collapse state is stored under. */
  id: string;
  label: string;
  /** The catch-all section ("Ungrouped", unknown owner): listed last. */
  fallback: boolean;
  rows: ArtifactListItem[];
}

/**
 * The rows under their headings. Row order inside a section is the order
 * given (sort first, then group). "none" yields one unlabelled section.
 * Collections and owners are listed alphabetically with the catch-all last
 * and "You" first; types in chip order.
 */
export function groupArtifacts(items: readonly ArtifactListItem[], groupBy: GroupBy, labels: ViewLabels): ArtifactSection[] {
  if (groupBy === "none") return items.length > 0 ? [{ id: "none", label: "", fallback: false, rows: [...items] }] : [];

  const sections = new Map<string, ArtifactSection & { order: number }>();
  const add = (id: string, label: string, order: number, fallback: boolean, item: ArtifactListItem) => {
    const section = sections.get(id);
    if (section) section.rows.push(item);
    else sections.set(id, { id, label, fallback, order, rows: [item] });
  };

  for (const item of items) {
    if (groupBy === "collection") {
      if (item.collection) add(`collection:${item.collection}`, item.collection, 1, false, item);
      else add("collection:", labels.ungrouped, 2, true, item);
    } else if (groupBy === "type") {
      const chip = typeChipOf(item);
      add(`type:${chip}`, labels.type(chip), TYPE_CHIPS.indexOf(chip), false, item);
    } else if (item.mine) {
      add("owner:me", labels.you, 0, false, item);
    } else if (item.owner) {
      add(`owner:${item.owner.id}`, item.owner.name ?? labels.unknownOwner, item.owner.name ? 1 : 2, !item.owner.name, item);
    } else {
      add("owner:", labels.unknownOwner, 2, true, item);
    }
  }

  return [...sections.values()]
    .sort((a, b) => a.order - b.order || collator.compare(a.label, b.label))
    .map(({ order: _order, ...section }) => section);
}

/** The whole pipeline: filter → sort → group. */
export function buildView(
  items: readonly ArtifactListItem[],
  state: ViewFilter & { groupBy: GroupBy; sort: SortState },
  isFavorite: (name: string) => boolean,
  labels: ViewLabels,
): { rows: ArtifactListItem[]; sections: ArtifactSection[] } {
  const rows = sortArtifacts(filterArtifacts(items, state, isFavorite), state.sort, labels);
  return { rows, sections: groupArtifacts(rows, state.groupBy, labels) };
}

/** Every collection name in use, alphabetically — the suggestions of "Move to collection…". */
export function collectionNames(items: readonly ArtifactListItem[]): string[] {
  const names = new Set<string>();
  for (const item of items) if (item.collection) names.add(item.collection);
  return [...names].sort(collator.compare);
}

/** Every tag in use, alphabetically — the suggestions of the tag inputs. */
export function tagNames(items: readonly ArtifactListItem[]): string[] {
  const names = new Set<string>();
  for (const item of items) for (const tag of item.tags) names.add(tag);
  return [...names].sort(collator.compare);
}

/**
 * The row's second line. The description when there is one. Otherwise the
 * file name — but only when it says something the first line does not:
 * never `index.html` (every app has that one), never a repeat of the title
 * or the slug, with or without its extension.
 */
export function secondLine(
  item: Pick<ArtifactListItem, "description" | "filename" | "displayTitle" | "name">,
): { kind: "description" | "filename"; text: string } | null {
  if (item.description) return { kind: "description", text: item.description };
  const filename = item.filename.trim();
  if (!filename) return null;
  const lower = filename.toLowerCase();
  if (lower === "index.html" || lower === "index.htm") return null;
  const stem = lower.replace(/\.[^.]+$/, "");
  for (const shown of [item.displayTitle, item.name]) {
    const other = shown.trim().toLowerCase();
    if (other === lower || other === stem) return null;
  }
  return { kind: "filename", text: filename };
}

// --- per-browser persistence (the storage is passed in; parsing is defensive) ---

export const VIEW_STORAGE_KEY = "exulu.artifacts.view";
export const COLLAPSED_STORAGE_KEY = "exulu.artifacts.collapsed";

export interface StoredView {
  groupBy: GroupBy;
  sort: SortState;
}

export const DEFAULT_VIEW: StoredView = { groupBy: "collection", sort: null };

type ReadStore = Pick<Storage, "getItem"> | null | undefined;
type WriteStore = Pick<Storage, "setItem"> | null | undefined;

/** The stored grouping and sort; anything unreadable or unknown falls back to the default, field by field. */
export function readStoredView(storage: ReadStore): StoredView {
  try {
    const parsed: unknown = JSON.parse(storage?.getItem(VIEW_STORAGE_KEY) ?? "null");
    if (typeof parsed !== "object" || parsed === null) return DEFAULT_VIEW;
    const { groupBy, sort } = parsed as { groupBy?: unknown; sort?: unknown };
    const s = sort as { key?: unknown; dir?: unknown } | null | undefined;
    const validSort: SortState =
      s && SORT_KEYS.includes(s.key as SortKey) && (s.dir === "asc" || s.dir === "desc")
        ? { key: s.key as SortKey, dir: s.dir as "asc" | "desc" }
        : null;
    return {
      groupBy: GROUP_BYS.includes(groupBy as GroupBy) ? (groupBy as GroupBy) : DEFAULT_VIEW.groupBy,
      sort: validSort,
    };
  } catch {
    return DEFAULT_VIEW;
  }
}

export function writeStoredView(storage: WriteStore, view: StoredView): void {
  try {
    storage?.setItem(VIEW_STORAGE_KEY, JSON.stringify(view));
  } catch {
    // private mode / full quota: the choice simply does not survive a reload
  }
}

/** The ids of the collapsed sections (see ArtifactSection.id). */
export function readCollapsed(storage: ReadStore): Set<string> {
  try {
    const parsed: unknown = JSON.parse(storage?.getItem(COLLAPSED_STORAGE_KEY) ?? "[]");
    return new Set(Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === "string") : []);
  } catch {
    return new Set();
  }
}

export function writeCollapsed(storage: WriteStore, collapsed: ReadonlySet<string>): void {
  try {
    storage?.setItem(COLLAPSED_STORAGE_KEY, JSON.stringify([...collapsed]));
  } catch {
    // as above
  }
}
