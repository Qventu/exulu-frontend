import { describe, expect, it } from "vitest";

import {
  buildView,
  collectionNames,
  DEFAULT_VIEW,
  filterArtifacts,
  groupArtifacts,
  isStale,
  matchesSearch,
  nextSort,
  occurringTypeChips,
  readCollapsed,
  readStoredView,
  secondLine,
  sortArtifacts,
  tagNames,
  typeChipOf,
  writeCollapsed,
  writeStoredView,
  type ViewFilter,
  type ViewLabels,
} from "./artifact-view";
import { testItem } from "./test-item";

/**
 * The Artifacts list as a pure function: which rows a view shows, in what
 * order, under which headings.
 */

const NOW = new Date("2026-12-01T12:00:00.000Z");
const daysAgo = (days: number) => new Date(NOW.getTime() - days * 86_400_000).toISOString();

const labels: ViewLabels = {
  you: "You",
  unknownOwner: "Unknown",
  ungrouped: "Ungrouped",
  type: (chip) => chip,
  kind: (item) => item.type.kind,
};

const ada = { id: 1, name: "Ada Admin" };
const ben = { id: 2, name: "Ben Builder" };

const cockpit = testItem("tender-cockpit", "index.html", {
  title: "Tender cockpit",
  description: "Every open tender at a glance",
  tags: ["pitch", "dashboard"],
  collection: "Pitch",
  owner: ada,
  mine: true,
  updatedAt: daysAgo(2),
  lastOpenedAt: daysAgo(1),
  opens30d: 40,
});
const exportTemplate = testItem("export-template", "pitch-matrix.xlsx", {
  kind: "template",
  title: "Excel export",
  tags: ["pitch", "excel"],
  collection: "Vorlagen",
  owner: ben,
  mine: false,
  canManage: false,
  updatedAt: daysAgo(10),
  lastOpenedAt: daysAgo(120),
  opens30d: 0,
});
const deck = testItem("q3-deck", "q3-deck.pdf", {
  owner: ben,
  mine: false,
  canManage: false,
  updatedAt: daysAgo(30),
  lastOpenedAt: null,
  createdAt: daysAgo(200),
  opens30d: 0,
});
const notes = testItem("notes", "notes.md", { owner: ada, mine: true, collection: "Pitch", updatedAt: daysAgo(1), lastOpenedAt: daysAgo(5), opens30d: 3 });
const oldLogo = testItem("old-logo", "logo.png", { owner: ada, mine: true, archived: true, archivedAt: daysAgo(3), tags: ["brand"] });

const ALL = [cockpit, exportTemplate, deck, notes, oldLogo];
const names = (rows: { name: string }[]) => rows.map((row) => row.name);
const filter = (patch: Partial<ViewFilter> = {}): ViewFilter => ({ scope: "all", types: [], tag: null, search: "", ...patch });
const favourite = (name: string) => name === "q3-deck";

describe("filterArtifacts", () => {
  it("hides archived artifacts from every view but the archive, which shows nothing else", () => {
    for (const scope of ["all", "favorites", "mine", "shared"] as const) {
      expect(names(filterArtifacts(ALL, filter({ scope }), () => true))).not.toContain("old-logo");
    }
    expect(names(filterArtifacts(ALL, filter({ scope: "archive" }), favourite))).toEqual(["old-logo"]);
    // Not even a search or a tag brings an archived artifact into another view.
    expect(filterArtifacts(ALL, filter({ search: "logo" }), favourite)).toEqual([]);
    expect(filterArtifacts(ALL, filter({ tag: "brand" }), favourite)).toEqual([]);
  });

  it("applies the scope chips", () => {
    expect(names(filterArtifacts(ALL, filter(), favourite))).toEqual(["tender-cockpit", "export-template", "q3-deck", "notes"]);
    expect(names(filterArtifacts(ALL, filter({ scope: "favorites" }), favourite))).toEqual(["q3-deck"]);
    expect(names(filterArtifacts(ALL, filter({ scope: "mine" }), favourite))).toEqual(["tender-cockpit", "notes"]);
    expect(names(filterArtifacts(ALL, filter({ scope: "shared" }), favourite))).toEqual(["export-template", "q3-deck"]);
  });

  it("combines scope, several type chips, a tag and the search", () => {
    // Type chips are any-of.
    expect(names(filterArtifacts(ALL, filter({ types: ["template", "pdf"] }), favourite))).toEqual(["export-template", "q3-deck"]);
    // … narrowed by scope …
    expect(names(filterArtifacts(ALL, filter({ scope: "favorites", types: ["template", "pdf"] }), favourite))).toEqual(["q3-deck"]);
    // … by a tag …
    expect(names(filterArtifacts(ALL, filter({ tag: "pitch" }), favourite))).toEqual(["tender-cockpit", "export-template"]);
    expect(names(filterArtifacts(ALL, filter({ tag: "pitch", types: ["app"] }), favourite))).toEqual(["tender-cockpit"]);
    // … and by the search, all at once.
    expect(names(filterArtifacts(ALL, filter({ scope: "shared", tag: "pitch", types: ["template"], search: "excel" }), favourite))).toEqual(["export-template"]);
    expect(filterArtifacts(ALL, filter({ scope: "mine", tag: "pitch", types: ["template"] }), favourite)).toEqual([]);
  });
});

describe("matchesSearch", () => {
  it("looks in title, slug, file name, description, tags, collection and the owner's name", () => {
    expect(matchesSearch(cockpit, "Tender COCKPIT")).toBe(true); // title, any case
    expect(matchesSearch(cockpit, "tender-cockpit")).toBe(true); // slug
    expect(matchesSearch(exportTemplate, "pitch-matrix.xlsx")).toBe(true); // file name
    expect(matchesSearch(cockpit, "at a glance")).toBe(true); // description
    expect(matchesSearch(cockpit, "dashboard")).toBe(true); // tag
    expect(matchesSearch(exportTemplate, "vorlagen")).toBe(true); // collection
    expect(matchesSearch(exportTemplate, "ben builder")).toBe(true); // owner
    expect(matchesSearch(cockpit, "ben")).toBe(false);
  });

  it("needs every term, each of which may come from a different field", () => {
    expect(matchesSearch(exportTemplate, "excel vorlagen ben")).toBe(true);
    expect(matchesSearch(exportTemplate, "excel dashboard")).toBe(false);
    expect(matchesSearch(exportTemplate, "   ")).toBe(true);
  });
});

describe("type chips", () => {
  it("maps kinds to chips: template wins over the file, text/data/file are Other", () => {
    expect(typeChipOf(exportTemplate)).toBe("template");
    expect(typeChipOf(cockpit)).toBe("app");
    expect(typeChipOf(notes)).toBe("other");
    expect(typeChipOf(testItem("d", "d.json"))).toBe("other");
    expect(typeChipOf(testItem("z", "z.zip"))).toBe("other");
    expect(typeChipOf(testItem("s", "s.csv"))).toBe("sheet");
  });

  it("offers only the kinds that occur in the scope, in the fixed order", () => {
    expect(occurringTypeChips(ALL, "all", favourite)).toEqual(["app", "template", "pdf", "other"]);
    expect(occurringTypeChips(ALL, "mine", favourite)).toEqual(["app", "other"]);
    // The archived image only counts in the archive.
    expect(occurringTypeChips(ALL, "archive", favourite)).toEqual(["image"]);
    // A pressed chip stays so it can be released.
    expect(occurringTypeChips(ALL, "mine", favourite, ["pdf"])).toEqual(["app", "pdf", "other"]);
  });
});

describe("isStale", () => {
  it("marks an artifact last opened 90 or more days ago", () => {
    expect(isStale(testItem("a", "a.html", { lastOpenedAt: daysAgo(90) }), NOW)).toBe(true);
    expect(isStale(testItem("a", "a.html", { lastOpenedAt: daysAgo(89) }), NOW)).toBe(false);
    expect(isStale(exportTemplate, NOW)).toBe(true);
  });

  it("marks a never-opened artifact only once it is 90 days old", () => {
    expect(isStale(testItem("a", "a.html", { lastOpenedAt: null, createdAt: daysAgo(200) }), NOW)).toBe(true);
    expect(isStale(testItem("a", "a.html", { lastOpenedAt: null, createdAt: daysAgo(10) }), NOW)).toBe(false);
  });

  it("never marks an archived artifact, or one whose opens the backend does not record", () => {
    expect(isStale(testItem("a", "a.html", { lastOpenedAt: daysAgo(400), archived: true }), NOW)).toBe(false);
    expect(isStale(testItem("a", "a.html", { lastOpenedAt: null, createdAt: daysAgo(400), opens30d: null }), NOW)).toBe(false);
  });
});

describe("sortArtifacts", () => {
  const live = [cockpit, exportTemplate, deck, notes];

  it("keeps the delivered order without a sort", () => {
    expect(names(sortArtifacts(live, null, labels))).toEqual(names(live));
  });

  it("sorts by the display title, not the slug", () => {
    // "Excel export" (slug export-template) < notes < q3-deck < "Tender cockpit"
    expect(names(sortArtifacts(live, { key: "title", dir: "asc" }, labels))).toEqual(["export-template", "notes", "q3-deck", "tender-cockpit"]);
    expect(names(sortArtifacts(live, { key: "title", dir: "desc" }, labels))).toEqual(["tender-cockpit", "q3-deck", "notes", "export-template"]);
  });

  it("sorts by type label and by owner as shown (the viewer's own are \"You\")", () => {
    expect(names(sortArtifacts(live, { key: "type", dir: "asc" }, labels))).toEqual(["tender-cockpit", "q3-deck", "export-template", "notes"]);
    // Ben Builder < You; ties keep their order.
    expect(names(sortArtifacts(live, { key: "owner", dir: "asc" }, labels))).toEqual(["export-template", "q3-deck", "tender-cockpit", "notes"]);
  });

  it("sorts by last modified and by opens", () => {
    expect(names(sortArtifacts(live, { key: "updatedAt", dir: "desc" }, labels))).toEqual(["notes", "tender-cockpit", "export-template", "q3-deck"]);
    expect(names(sortArtifacts(live, { key: "opens", dir: "desc" }, labels))).toEqual(["tender-cockpit", "notes", "export-template", "q3-deck"]);
  });

  it("puts never-opened artifacts last in either direction", () => {
    expect(names(sortArtifacts(live, { key: "lastOpenedAt", dir: "desc" }, labels))).toEqual(["tender-cockpit", "notes", "export-template", "q3-deck"]);
    expect(names(sortArtifacts(live, { key: "lastOpenedAt", dir: "asc" }, labels))).toEqual(["export-template", "notes", "tender-cockpit", "q3-deck"]);
  });

  it("cycles a header through ascending, descending and off", () => {
    expect(nextSort(null, "title")).toEqual({ key: "title", dir: "asc" });
    expect(nextSort({ key: "title", dir: "asc" }, "title")).toEqual({ key: "title", dir: "desc" });
    expect(nextSort({ key: "title", dir: "desc" }, "title")).toBeNull();
    expect(nextSort({ key: "title", dir: "desc" }, "opens")).toEqual({ key: "opens", dir: "asc" });
  });
});

describe("groupArtifacts", () => {
  const live = [cockpit, exportTemplate, deck, notes];

  it("groups by collection, alphabetically, with the ungrouped last", () => {
    const sections = groupArtifacts(live, "collection", labels);
    expect(sections.map((s) => [s.label, names(s.rows), s.fallback])).toEqual([
      ["Pitch", ["tender-cockpit", "notes"], false],
      ["Vorlagen", ["export-template"], false],
      ["Ungrouped", ["q3-deck"], true],
    ]);
    expect(sections.map((s) => s.id)).toEqual(["collection:Pitch", "collection:Vorlagen", "collection:"]);
  });

  it("groups by type in chip order", () => {
    expect(groupArtifacts(live, "type", labels).map((s) => [s.label, names(s.rows)])).toEqual([
      ["app", ["tender-cockpit"]],
      ["template", ["export-template"]],
      ["pdf", ["q3-deck"]],
      ["other", ["notes"]],
    ]);
  });

  it("groups by owner with the viewer first and unknown owners last", () => {
    const orphan = testItem("orphan", "orphan.pdf", { owner: null, mine: false });
    expect(groupArtifacts([...live, orphan], "owner", labels).map((s) => [s.id, s.label, names(s.rows)])).toEqual([
      ["owner:me", "You", ["tender-cockpit", "notes"]],
      ["owner:2", "Ben Builder", ["export-template", "q3-deck"]],
      ["owner:", "Unknown", ["orphan"]],
    ]);
  });

  it("yields one unlabelled section without grouping, and none for an empty list", () => {
    expect(groupArtifacts(live, "none", labels)).toEqual([{ id: "none", label: "", fallback: false, rows: live }]);
    expect(groupArtifacts([], "none", labels)).toEqual([]);
    expect(groupArtifacts([], "collection", labels)).toEqual([]);
  });

  it("keeps the sorted order inside each section (buildView: filter, sort, group)", () => {
    const view = buildView(ALL, { ...filter(), groupBy: "collection", sort: { key: "title", dir: "desc" } }, favourite, labels);
    expect(names(view.rows)).toEqual(["tender-cockpit", "q3-deck", "notes", "export-template"]);
    expect(view.sections.map((s) => [s.label, names(s.rows)])).toEqual([
      ["Pitch", ["tender-cockpit", "notes"]],
      ["Vorlagen", ["export-template"]],
      ["Ungrouped", ["q3-deck"]],
    ]);
  });
});

describe("suggestions", () => {
  it("lists the collections and tags in use, once each, alphabetically", () => {
    expect(collectionNames(ALL)).toEqual(["Pitch", "Vorlagen"]);
    expect(tagNames(ALL)).toEqual(["brand", "dashboard", "excel", "pitch"]);
  });
});

describe("secondLine", () => {
  const line = (overrides: Parameters<typeof testItem>[2], filename = "index.html", name = "tender-cockpit") => secondLine(testItem(name, filename, overrides));

  it("shows the description when there is one", () => {
    expect(line({ description: "Every open tender" })).toEqual({ kind: "description", text: "Every open tender" });
  });

  it("shows the file name only when it adds information", () => {
    expect(line({})).toBeNull(); // index.html says nothing
    expect(line({}, "tender-cockpit.html")).toBeNull(); // repeats the slug
    expect(line({ title: "Pitch Matrix" }, "pitch matrix.xlsx", "export")).toBeNull(); // repeats the title
    expect(line({ title: "Excel export" }, "pitch-matrix.xlsx", "export")).toEqual({ kind: "filename", text: "pitch-matrix.xlsx" });
  });
});

describe("per-browser persistence", () => {
  const memory = () => {
    const data = new Map<string, string>();
    return { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => void data.set(key, value) };
  };

  it("round-trips grouping and sort", () => {
    const store = memory();
    writeStoredView(store, { groupBy: "owner", sort: { key: "opens", dir: "desc" } });
    expect(readStoredView(store)).toEqual({ groupBy: "owner", sort: { key: "opens", dir: "desc" } });
  });

  it("falls back to the default for missing, broken or unknown values", () => {
    expect(readStoredView(null)).toEqual(DEFAULT_VIEW);
    expect(readStoredView({ getItem: () => "not json" })).toEqual(DEFAULT_VIEW);
    expect(readStoredView({ getItem: () => '{"groupBy":"colour","sort":{"key":"size","dir":"up"}}' })).toEqual(DEFAULT_VIEW);
    expect(readStoredView({ getItem: () => '{"groupBy":"type"}' })).toEqual({ groupBy: "type", sort: null });
    expect(
      readStoredView({
        getItem: () => {
          throw new Error("denied");
        },
      }),
    ).toEqual(DEFAULT_VIEW);
  });

  it("round-trips the collapsed sections and survives a storage that throws", () => {
    const store = memory();
    writeCollapsed(store, new Set(["collection:Pitch", "collection:"]));
    expect(readCollapsed(store)).toEqual(new Set(["collection:Pitch", "collection:"]));
    expect(readCollapsed({ getItem: () => '{"not":"an array"}' })).toEqual(new Set());
    expect(() =>
      writeCollapsed(
        {
          setItem: () => {
            throw new Error("quota");
          },
        },
        new Set(["x"]),
      ),
    ).not.toThrow();
  });
});
