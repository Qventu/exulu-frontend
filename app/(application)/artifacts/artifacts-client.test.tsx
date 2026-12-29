// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import enMessages from "@/messages/en.json";

import type { ArtifactListItem } from "./hooks";
import { testItem } from "./test-item";

/**
 * The page's grouping: starred artifacts as preview cards above the table,
 * in star order; the table keeps every artifact. Data layer and dialogs are
 * mocked — this is the layout rule, not Apollo.
 */

const data = vi.hoisted(() => ({
  items: [] as ArtifactListItem[],
  favorites: [] as string[],
  legacy: false,
  push: vi.fn(),
  refetch: vi.fn(),
}));
const api = vi.hoisted(() => ({ update: vi.fn(), deleteByName: vi.fn() }));
const toasts = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("@/lib/api/shared-artifacts", () => ({ sharedArtifactsApi: api }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: data.push, replace: vi.fn() }),
}));
vi.mock("sonner", () => ({ toast: toasts }));
vi.mock("./hooks", () => ({
  useSharedArtifacts: () => ({
    items: data.items,
    loading: false,
    error: undefined,
    refetch: data.refetch,
    legacy: data.legacy,
  }),
  useFavoriteArtifacts: () => ({
    favoriteNames: data.favorites,
    isFavorite: (name: string) => data.favorites.includes(name),
    toggle: vi.fn(),
    replaceFavorite: vi.fn(),
    canFavorite: true,
  }),
}));
vi.mock("./components/artifact-preview", () => ({
  ArtifactPreview: ({ item }: { item: ArtifactListItem }) => (
    <div data-testid={`preview-${item.name}`} />
  ),
}));
vi.mock("./components/create-dialog", () => ({
  CreateArtifactDialog: () => null,
}));
vi.mock("./components/details-dialog", () => ({
  DetailsDialog: () => null,
}));
vi.mock("./components/versions-dialog", () => ({
  VersionsDialog: () => null,
}));
// The replace dialog is probed for what the page hands it: which artifact,
// and — for a file dropped on a row — which file.
vi.mock("./components/replace-file-dialog", () => ({
  ReplaceFileDialog: ({ item, initialFile }: { item: ArtifactListItem | null; initialFile?: File | null }) =>
    item ? <div data-testid="replace-dialog" data-name={item.name} data-file={initialFile?.name ?? ""} /> : null,
}));
vi.mock("./components/sharing-dialog", () => ({ SharingDialog: () => null }));
vi.mock("./components/delete-dialog", () => ({
  DeleteArtifactDialog: () => null,
}));

import { ArtifactsClient } from "./artifacts-client";

const t = enMessages.artifacts;

const item = (name: string, filename: string, overrides: Parameters<typeof testItem>[2] = {}): ArtifactListItem => testItem(name, filename, overrides);

const precedes = (a: Element, b: Element) =>
  (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;

function renderPage() {
  return render(
    <NextIntlClientProvider locale="en" messages={enMessages}>
      <ArtifactsClient />
    </NextIntlClientProvider>,
  );
}

describe("ArtifactsClient favourites", () => {
  beforeEach(() => {
    window.localStorage.clear();
    data.legacy = false;
    data.items = [
      item("q3-report", "q3-report.html"),
      item("deck", "deck.pdf"),
      item("logo", "logo.png"),
    ];
    data.favorites = [];
  });
  afterEach(cleanup);

  it("shows starred artifacts as preview cards above the table, in star order", () => {
    data.favorites = ["logo", "q3-report"];
    renderPage();
    const section = screen.getByRole("region", { name: t.filterFavorites });
    const previews = within(section)
      .getAllByTestId(/preview-/)
      .map((el) => el.getAttribute("data-testid"));
    expect(previews).toEqual(["preview-logo", "preview-q3-report"]);
    expect(precedes(section, screen.getByRole("table"))).toBe(true);
    // The table still lists every artifact.
    expect(within(screen.getByRole("table")).getAllByRole("row")).toHaveLength(
      4,
    );
    expect(screen.getByRole("heading", { name: t.allArtifacts })).toBeDefined();
  });

  it("renders no section and no heading when nothing is starred", () => {
    renderPage();
    expect(
      screen.queryByRole("region", { name: t.filterFavorites }),
    ).toBeNull();
    expect(screen.queryByRole("heading", { name: t.allArtifacts })).toBeNull();
  });

  it("hides the cards while searching or filtering", () => {
    data.favorites = ["deck"];
    renderPage();
    fireEvent.change(
      screen.getByRole("textbox", { name: t.searchPlaceholder }),
      { target: { value: "deck" } },
    );
    expect(
      screen.queryByRole("region", { name: t.filterFavorites }),
    ).toBeNull();
    fireEvent.change(
      screen.getByRole("textbox", { name: t.searchPlaceholder }),
      { target: { value: "" } },
    );
    expect(
      screen.getByRole("region", { name: t.filterFavorites }),
    ).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: t.filterMine }));
    expect(
      screen.queryByRole("region", { name: t.filterFavorites }),
    ).toBeNull();
  });
});

describe("ArtifactsClient library", () => {
  const NOW = Date.now();
  const daysAgo = (days: number) => new Date(NOW - days * 86_400_000).toISOString();
  const ben = { id: 2, name: "Ben Builder" };

  beforeEach(() => {
    window.localStorage.clear();
    data.legacy = false;
    data.favorites = [];
    data.push.mockReset();
    data.refetch.mockReset().mockResolvedValue(undefined);
    api.update.mockReset().mockResolvedValue({});
    api.deleteByName.mockReset().mockResolvedValue(null);
    toasts.success.mockReset();
    toasts.error.mockReset();
    data.items = [
      item("tender-cockpit", "index.html", { title: "Tender cockpit", description: "Every open tender at a glance", tags: ["pitch"], collection: "Pitch", lastOpenedAt: daysAgo(1) }),
      item("export-template", "pitch-matrix.xlsx", { kind: "template", title: "Excel export", tags: ["pitch", "excel"], collection: "Vorlagen", lastOpenedAt: daysAgo(1) }),
      item("q3-deck", "q3-deck.pdf", { mine: false, canManage: false, owner: ben, lastOpenedAt: daysAgo(1) }),
      item("old-logo", "logo.png", { title: "Old logo", archived: true, archivedAt: daysAgo(3) }),
    ];
  });
  afterEach(cleanup);

  const titles = () =>
    screen.getAllByRole("link", { name: new RegExp(`^${t.open}: `) }).map((link) => link.textContent);
  const chip = (name: string) => screen.getByRole("button", { name, pressed: false });
  const sectionHeadings = () =>
    screen
      .getAllByRole("button")
      .filter((button) => button.closest("th") && button.hasAttribute("aria-expanded"))
      .map((button) => button.querySelector("span")?.textContent);

  it("shows the display title, groups by collection and keeps archived artifacts out", () => {
    renderPage();
    expect(titles()).toEqual(["Tender cockpit", "Excel export", "q3-deck"]);
    expect(sectionHeadings()).toEqual(["Pitch", "Vorlagen", t.ungrouped]);
    // "3 of 3": the archived one is not part of this view's total either.
    expect(screen.getByText(t.countOf.replace("{shown}", "3").replace("{total}", "3"))).toBeDefined();
  });

  it("has an Archive view that shows the archived artifacts and nothing else", () => {
    renderPage();
    fireEvent.click(chip(t.filterArchive));
    expect(titles()).toEqual(["Old logo"]);
    expect(screen.getByText(t.archiveHint)).toBeDefined();
    fireEvent.click(chip(t.filterMine));
    expect(titles()).toEqual(["Tender cockpit", "Excel export"]);
  });

  it("offers type chips only for the kinds that occur, combinable with the scope chips and the search", () => {
    renderPage();
    const typeGroup = screen.getByRole("group", { name: t.filterTypeLabel });
    expect(within(typeGroup).getAllByRole("button").map((button) => button.textContent)).toEqual([t.typeApp, t.typeTemplate, t.typePdf]);
    fireEvent.click(within(typeGroup).getByRole("button", { name: t.typeTemplate }));
    fireEvent.click(within(typeGroup).getByRole("button", { name: t.typePdf }));
    expect(titles()).toEqual(["Excel export", "q3-deck"]);
    fireEvent.click(chip(t.filterShared));
    // Entering a scope starts the type filter clean; the chips are that scope's kinds.
    expect(titles()).toEqual(["q3-deck"]);
    fireEvent.click(chip(t.filterAll));
    fireEvent.click(within(screen.getByRole("group", { name: t.filterTypeLabel })).getByRole("button", { name: t.typeTemplate }));
    fireEvent.change(screen.getByRole("textbox", { name: t.searchPlaceholder }), { target: { value: "cockpit" } });
    expect(screen.queryAllByRole("link", { name: new RegExp(`^${t.open}: `) })).toHaveLength(0);
    expect(screen.getByText(t.emptyFilteredTitle)).toBeDefined();
  });

  it("searches title, description, tags, collection and the owner's name", () => {
    renderPage();
    const search = (value: string) => {
      fireEvent.change(screen.getByRole("textbox", { name: t.searchPlaceholder }), { target: { value } });
      return titles();
    };
    expect(search("excel export")).toEqual(["Excel export"]); // title
    expect(search("at a glance")).toEqual(["Tender cockpit"]); // description
    expect(search("excel")).toEqual(["Excel export"]); // tag
    expect(search("vorlagen")).toEqual(["Excel export"]); // collection
    expect(search("ben builder")).toEqual(["q3-deck"]); // owner
  });

  it("filters by a clicked tag and shows the filter as a chip that removes it", () => {
    renderPage();
    // Tags are in the row detail, which the row's menu unfolds.
    const row = screen.getByRole("link", { name: `${t.open}: Excel export` }).closest("tr") as HTMLElement;
    fireEvent.keyDown(within(row).getByRole("button", { name: `${t.moreActions}: Excel export` }), { key: "Enter" });
    fireEvent.click(screen.getByRole("menuitem", { name: t.showDetails }));
    fireEvent.click(screen.getByRole("button", { name: t.filterByTag.replace("{tag}", "excel") }));
    expect(titles()).toEqual(["Excel export"]);
    fireEvent.click(screen.getByRole("button", { name: t.clearTagFilter.replace("{tag}", "excel") }));
    expect(titles()).toEqual(["Tender cockpit", "Excel export", "q3-deck"]);
  });

  it("remembers grouping and collapsed sections per browser", () => {
    window.localStorage.setItem("exulu.artifacts.collapsed", JSON.stringify(["collection:Pitch"]));
    renderPage();
    expect(titles()).toEqual(["Excel export", "q3-deck"]);
    fireEvent.click(screen.getAllByRole("button").find((button) => button.closest("th") && button.textContent?.includes("Vorlagen"))!);
    expect(JSON.parse(window.localStorage.getItem("exulu.artifacts.collapsed") ?? "[]").sort()).toEqual(["collection:Pitch", "collection:Vorlagen"]);
    cleanup();

    window.localStorage.clear();
    window.localStorage.setItem("exulu.artifacts.view", JSON.stringify({ groupBy: "none", sort: { key: "title", dir: "desc" } }));
    renderPage();
    expect(sectionHeadings()).toEqual([]);
    expect(titles()).toEqual(["Tender cockpit", "q3-deck", "Excel export"]);
    // A click on a header changes the stored sort.
    fireEvent.click(within(screen.getByRole("columnheader", { name: t.columnName })).getByRole("button"));
    expect(JSON.parse(window.localStorage.getItem("exulu.artifacts.view") ?? "{}")).toEqual({ groupBy: "none", sort: null });
  });

  it("opens the replace dialog with a file dropped on a row already chosen", () => {
    renderPage();
    const row = screen.getByRole("link", { name: `${t.open}: Excel export` }).closest("tr") as HTMLElement;
    const file = new File(["x"], "pitch-matrix-v2.xlsx");
    fireEvent.drop(row, { dataTransfer: { types: ["Files"], files: [file] } });
    const dialog = screen.getByTestId("replace-dialog");
    expect(dialog.getAttribute("data-name")).toBe("export-template");
    expect(dialog.getAttribute("data-file")).toBe("pitch-matrix-v2.xlsx");
    // Nothing was sent: the dialog still has to be confirmed.
    expect(api.update).not.toHaveBeenCalled();
  });

  it("archives the manageable part of a selection, reports n of m and refetches once", async () => {
    renderPage();
    fireEvent.click(screen.getByRole("checkbox", { name: t.selectAllInView }));
    // Three selected, two of them the viewer's to change.
    expect(screen.getByText(t.bulkSelectedSome.replace("{count}", "3").replace("{manageable}", "2"))).toBeDefined();
    api.update.mockImplementation(async (name: string) => {
      if (name === "export-template") throw new Error("locked");
      return {};
    });
    fireEvent.click(screen.getByRole("button", { name: t.archive }));
    await waitFor(() => expect(data.refetch).toHaveBeenCalledTimes(1));
    expect(api.update.mock.calls.map(([name, input]) => [name, input]).sort()).toEqual([
      ["export-template", { archived: true }],
      ["tender-cockpit", { archived: true }],
    ]);
    expect(toasts.success).toHaveBeenCalledWith(
      t.bulkChanged.replace("{changed}", "1").replace("{selected}", "3"),
      expect.objectContaining({ description: expect.stringContaining("locked") }),
    );
    // The selection is cleared with the run.
    await waitFor(() => expect(screen.queryByRole("button", { name: t.archive })).toBeNull());
  });

  it("offers Unarchive instead of Archive in the archive view", () => {
    renderPage();
    fireEvent.click(chip(t.filterArchive));
    fireEvent.click(screen.getByRole("checkbox", { name: t.selectAllInView }));
    expect(screen.getByRole("button", { name: t.unarchive })).toBeDefined();
    expect(screen.queryByRole("button", { name: t.archive })).toBeNull();
  });

  it("confirms a bulk delete with the count of what will actually be deleted", async () => {
    renderPage();
    fireEvent.click(screen.getByRole("checkbox", { name: t.selectAllInView }));
    fireEvent.click(screen.getByRole("button", { name: t.bulkDelete }));
    expect(screen.getByRole("alertdialog").textContent).toContain("Delete 2 artifacts?");
    expect(api.deleteByName).not.toHaveBeenCalled();
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: t.deleteConfirm }));
    await waitFor(() => expect(data.refetch).toHaveBeenCalledTimes(1));
    expect(api.deleteByName.mock.calls.map(([name]) => name).sort()).toEqual(["export-template", "tender-cockpit"]);
    expect(toasts.success).toHaveBeenCalledWith(t.bulkChanged.replace("{changed}", "2").replace("{selected}", "3"), expect.anything());
  });

  const sortTrigger = () => screen.getByRole("button", { name: new RegExp(`^${t.sortMenu}`) });
  const openSortMenu = () => {
    fireEvent.keyDown(sortTrigger(), { key: "Enter" });
    return screen.getByRole("menu");
  };

  it("sorts by a column that has no header, and says so", () => {
    data.items = [item("five", "five.html", { opens30d: 5 }), item("forty", "forty.html", { opens30d: 40 }), item("one", "one.html", { opens30d: 1 })];
    renderPage();
    expect(titles()).toEqual(["five", "forty", "one"]);
    // No sort yet: the control names none.
    expect(sortTrigger().textContent).not.toContain(t.columnOpens);
    fireEvent.click(within(openSortMenu()).getByRole("menuitem", { name: t.columnOpens }));
    expect(titles()).toEqual(["one", "five", "forty"]);
    expect(sortTrigger().textContent).toContain(`${t.columnOpens} ↑`);
    // The same key again turns the order around.
    fireEvent.click(within(openSortMenu()).getByRole("menuitem", { name: new RegExp(`^${t.columnOpens.replace(/[()]/g, "\\$&")}`) }));
    expect(titles()).toEqual(["forty", "five", "one"]);
    expect(sortTrigger().textContent).toContain(`${t.columnOpens} ↓`);
  });

  it("hides what an older backend cannot do: archive, usage columns, library bulk actions", () => {
    data.legacy = true;
    data.items = [item("mine", "report.html"), item("theirs", "deck.pdf", { mine: false, canManage: false, owner: { id: 9, name: null }, opens30d: null })];
    renderPage();
    expect(screen.queryByRole("button", { name: t.filterArchive })).toBeNull();
    expect(screen.queryByRole("columnheader", { name: t.columnLastOpened })).toBeNull();
    expect(screen.queryByRole("columnheader", { name: t.columnOpens })).toBeNull();
    // The date column falls back to what an older backend does know.
    expect(screen.getByRole("columnheader", { name: t.columnModified })).toBeDefined();
    expect(screen.queryByText(t.stale)).toBeNull();
    // Nor does the sort menu offer what is not recorded.
    const sortOptions = within(openSortMenu()).getAllByRole("menuitem").map((option) => option.textContent);
    expect(sortOptions).toEqual([t.columnName, t.columnType, t.columnOwner, t.columnModified]);
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
    // Owner falls back to the old Mine/Shared wording.
    const theirs = screen.getByRole("link", { name: `${t.open}: theirs` }).closest("tr") as HTMLElement;
    expect(within(theirs).getByText(t.shared)).toBeDefined();
    fireEvent.click(screen.getByRole("checkbox", { name: t.selectAllInView }));
    expect(screen.queryByRole("button", { name: t.archive })).toBeNull();
    expect(screen.queryByRole("button", { name: t.bulkMove })).toBeNull();
    expect(screen.getByRole("button", { name: t.bulkSharing })).toBeDefined();
    expect(screen.getByRole("button", { name: t.bulkDelete })).toBeDefined();
  });
});
