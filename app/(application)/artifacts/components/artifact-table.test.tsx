// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import enMessages from "@/messages/en.json";

import { groupArtifacts, type GroupBy, type SortState, type ViewLabels } from "../artifact-view";
import type { ArtifactListItem } from "../items";
import { testItem } from "../test-item";
import type { ArtifactRowActions } from "./artifact-row";

/**
 * The table: sections, sortable headers, selection, rows that open on click
 * without swallowing their controls, the template buttons, drag-and-drop
 * replace, tags, the row detail with "Used by".
 */

const nav = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: nav.push }) }));

import { ArtifactTable } from "./artifact-table";

const t = enMessages.artifacts;
const NOW = new Date("2026-12-01T12:00:00.000Z");
const daysAgo = (days: number) => new Date(NOW.getTime() - days * 86_400_000).toISOString();

const labels: ViewLabels = {
  you: t.you,
  unknownOwner: t.ownerUnknown,
  ungrouped: t.ungrouped,
  type: (chip) => chip,
  kind: (item) => item.type.kind,
};

const cockpit = testItem("tender-cockpit", "index.html", {
  title: "Tender cockpit",
  description: "Every open tender at a glance",
  tags: ["pitch", "dashboard", "sales", "weekly", "board"],
  collection: "Pitch",
  lastOpenedAt: daysAgo(1),
  opens30d: 40,
  versionCount: 2,
  agentSlots: [{ key: "analyse", agentName: "Pitch agent" }],
  usedBy: [{ id: "mv_pitch_export", name: "Excel export", at: daysAgo(3) }],
  updatedBy: { id: 2, name: "Ben Builder" },
});
const template = testItem("export-template", "pitch-matrix.xlsx", { kind: "template", title: "Excel export", collection: "Vorlagen", lastOpenedAt: daysAgo(200), opens30d: 0 });
const foreign = testItem("q3-deck", "q3-deck.pdf", { mine: false, canManage: false, owner: { id: 2, name: "Ben Builder" }, lastOpenedAt: daysAgo(2) });
const foreignTemplate = testItem("letterhead", "letterhead.docx", { kind: "template", mine: false, canManage: false, owner: { id: 2, name: "Ben Builder" }, lastOpenedAt: daysAgo(2) });

function makeActions(): { [K in keyof ArtifactRowActions]: ReturnType<typeof vi.fn> } {
  return {
    onOpenInNewTab: vi.fn(),
    onCopyLink: vi.fn(),
    onDownload: vi.fn(),
    onEdit: vi.fn(),
    onReplace: vi.fn(),
    onVersions: vi.fn(),
    onMove: vi.fn(),
    onArchive: vi.fn(),
    onSharing: vi.fn(),
    onAgents: vi.fn(),
    onDelete: vi.fn(),
    onTagClick: vi.fn(),
    onDropRejected: vi.fn(),
  };
}

function renderTable(items: ArtifactListItem[], props: Partial<React.ComponentProps<typeof ArtifactTable>> & { groupBy?: GroupBy } = {}) {
  const { groupBy = "collection", ...rest } = props;
  const actions = makeActions();
  const handlers = { onToggleSection: vi.fn(), onSort: vi.fn(), onSelect: vi.fn(), onSelectAll: vi.fn(), onToggleFavorite: vi.fn() };
  render(
    <NextIntlClientProvider locale="en" messages={enMessages}>
      <ArtifactTable
        sections={groupArtifacts(items, groupBy, labels)}
        collapsed={new Set()}
        sort={null}
        labels={labels}
        legacy={false}
        now={NOW}
        activeTag={null}
        canFavorite
        isFavorite={() => false}
        selected={new Set()}
        actions={actions as unknown as ArtifactRowActions}
        {...handlers}
        {...rest}
      />
    </NextIntlClientProvider>,
  );
  return { actions, ...handlers };
}

const rowOf = (title: string) => screen.getByRole("link", { name: `${t.open}: ${title}` }).closest("tr") as HTMLTableRowElement;
const files = (...names: string[]) => names.map((name) => new File(["x"], name));
const transfer = (list: File[]) => ({ dataTransfer: { types: ["Files"], files: list, dropEffect: "none" } });

describe("ArtifactTable", () => {
  beforeEach(() => nav.push.mockReset());
  afterEach(cleanup);

  describe("sections", () => {
    it("draws a collapsible heading per collection, with the ungrouped last", () => {
      const { onToggleSection } = renderTable([cockpit, template, foreign]);
      const headings = screen.getAllByRole("button", { expanded: true }).filter((button) => button.closest("th"));
      expect(headings.map((button) => button.textContent)).toEqual([expect.stringContaining("Pitch"), expect.stringContaining("Vorlagen"), expect.stringContaining(t.ungrouped)]);
      fireEvent.click(headings[1]!);
      expect(onToggleSection).toHaveBeenCalledWith("collection:Vorlagen");
    });

    it("hides the rows of a collapsed section and says so with aria-expanded", () => {
      renderTable([cockpit, template, foreign], { collapsed: new Set(["collection:Pitch"]) });
      expect(screen.queryByRole("link", { name: `${t.open}: Tender cockpit` })).toBeNull();
      expect(screen.getByRole("link", { name: `${t.open}: Excel export` })).toBeDefined();
      const pitch = screen.getAllByRole("button").find((button) => button.closest("th") && button.textContent?.includes("Pitch"))!;
      expect(pitch.getAttribute("aria-expanded")).toBe("false");
    });

    it("draws no heading when everything is ungrouped, or without grouping", () => {
      renderTable([foreign]);
      expect(screen.queryByText(t.ungrouped)).toBeNull();
      // header row + one artifact
      expect(screen.getAllByRole("row")).toHaveLength(2);
      cleanup();
      renderTable([cockpit, template], { groupBy: "none" });
      expect(screen.getAllByRole("row")).toHaveLength(3);
    });
  });

  describe("sorting", () => {
    it("exposes the sort on the headers and reports a click", () => {
      const sort: SortState = { key: "updatedAt", dir: "desc" };
      const { onSort } = renderTable([cockpit], { sort });
      const header = (name: string) => screen.getByRole("columnheader", { name });
      expect(header(t.columnModified).getAttribute("aria-sort")).toBe("descending");
      for (const name of [t.columnName, t.columnType, t.columnOwner, t.columnLastOpened, t.columnOpens]) {
        expect(header(name).getAttribute("aria-sort")).toBe("none");
      }
      // Access is a column, not a sort.
      expect(header(t.columnAccess).hasAttribute("aria-sort")).toBe(false);
      fireEvent.click(within(header(t.columnOpens)).getByRole("button"));
      expect(onSort).toHaveBeenCalledWith("opens");
    });

    it("has no usage columns on a backend that does not record opens", () => {
      renderTable([cockpit], { legacy: true });
      expect(screen.queryByRole("columnheader", { name: t.columnLastOpened })).toBeNull();
      expect(screen.queryByRole("columnheader", { name: t.columnOpens })).toBeNull();
      expect(screen.getByRole("columnheader", { name: t.columnModified })).toBeDefined();
    });
  });

  describe("opening", () => {
    it("opens the artifact on a click anywhere in the row, and has a real link for the keyboard", () => {
      renderTable([cockpit]);
      const link = screen.getByRole("link", { name: `${t.open}: Tender cockpit` });
      expect(link.getAttribute("href")).toBe("/artifacts/open/tender-cockpit");
      fireEvent.click(screen.getByText("Every open tender at a glance"));
      expect(nav.push).toHaveBeenCalledWith("/artifacts/open/tender-cockpit");
      // No separate Open button.
      expect(screen.queryByRole("button", { name: t.open })).toBeNull();
    });

    it("does not open when a control in the row is used", () => {
      const { actions, onSelect, onToggleFavorite } = renderTable([cockpit]);
      const row = rowOf("Tender cockpit");
      fireEvent.click(within(row).getByRole("button", { name: `${t.copyLink}: Tender cockpit` }));
      expect(actions.onCopyLink).toHaveBeenCalledWith(cockpit);
      fireEvent.click(within(row).getByRole("checkbox", { name: t.selectArtifact.replace("{name}", "Tender cockpit") }));
      expect(onSelect).toHaveBeenCalledWith("tender-cockpit", true);
      fireEvent.click(within(row).getByRole("button", { name: t.favorite }));
      expect(onToggleFavorite).toHaveBeenCalledWith("tender-cockpit");
      fireEvent.click(within(row).getByRole("button", { name: t.filterByTag.replace("{tag}", "pitch") }));
      expect(actions.onTagClick).toHaveBeenCalledWith("pitch");
      fireEvent.click(within(row).getByRole("button", { name: `${t.showDetails}: Tender cockpit` }));
      // A click in the padding of the checkbox or actions cell is not an open either.
      fireEvent.click(within(row).getByRole("checkbox").closest("td")!);
      expect(nav.push).not.toHaveBeenCalled();
    });

    it("shows the description on the second line, else a file name only when it says something", () => {
      renderTable([cockpit, template, foreign]);
      expect(within(rowOf("Tender cockpit")).getByText("Every open tender at a glance")).toBeDefined();
      expect(within(rowOf("Tender cockpit")).queryByText("index.html")).toBeNull();
      expect(within(rowOf("Excel export")).getByText("pitch-matrix.xlsx")).toBeDefined();
      // q3-deck.pdf only repeats the name.
      expect(within(rowOf("q3-deck")).queryByText("q3-deck.pdf")).toBeNull();
    });
  });

  describe("templates", () => {
    it("offers Download as the visible action and Replace file to managers", () => {
      const { actions } = renderTable([template, foreignTemplate, cockpit]);
      const row = rowOf("Excel export");
      expect(within(row).getAllByText(t.typeTemplate).length).toBeGreaterThan(0);
      fireEvent.click(within(row).getByRole("button", { name: `${t.download}: Excel export` }));
      expect(actions.onDownload).toHaveBeenCalledWith(template);
      fireEvent.click(within(row).getByRole("button", { name: `${t.replaceFile}: Excel export` }));
      expect(actions.onReplace).toHaveBeenCalledWith(template);
      expect(nav.push).not.toHaveBeenCalled();

      const theirs = rowOf("letterhead");
      expect(within(theirs).getByRole("button", { name: `${t.download}: letterhead` })).toBeDefined();
      expect(within(theirs).queryByRole("button", { name: `${t.replaceFile}: letterhead` })).toBeNull();
      // An app has neither button in its row.
      expect(within(rowOf("Tender cockpit")).queryByRole("button", { name: `${t.download}: Tender cockpit` })).toBeNull();
    });
  });

  describe("drag-and-drop replace", () => {
    it("highlights a manageable row and hands the dropped file to the replace dialog", () => {
      const { actions } = renderTable([cockpit]);
      const row = rowOf("Tender cockpit");
      const [file] = files("cockpit-v2.html");
      fireEvent.dragOver(row, transfer([file!]));
      expect(row.getAttribute("data-drop-target")).toBe("true");
      expect(within(row).getByText(t.dropToReplace)).toBeDefined();
      fireEvent.drop(row, transfer([file!]));
      expect(actions.onReplace).toHaveBeenCalledWith(cockpit, file);
      expect(row.hasAttribute("data-drop-target")).toBe(false);
      expect(nav.push).not.toHaveBeenCalled();
    });

    it("clears the highlight when the drag leaves the row", () => {
      renderTable([cockpit]);
      const row = rowOf("Tender cockpit");
      fireEvent.dragOver(row, transfer(files("a.html")));
      fireEvent.dragLeave(row, { relatedTarget: document.body });
      expect(row.hasAttribute("data-drop-target")).toBe(false);
    });

    it("ignores a drop on a row the viewer cannot manage", () => {
      const { actions } = renderTable([foreign]);
      const row = rowOf("q3-deck");
      fireEvent.dragOver(row, transfer(files("a.pdf")));
      expect(row.hasAttribute("data-drop-target")).toBe(false);
      fireEvent.drop(row, transfer(files("a.pdf")));
      expect(actions.onReplace).not.toHaveBeenCalled();
      expect(actions.onDropRejected).not.toHaveBeenCalled();
    });

    it("rejects anything but exactly one file, and ignores drags that carry no files", () => {
      const { actions } = renderTable([cockpit]);
      const row = rowOf("Tender cockpit");
      fireEvent.drop(row, transfer(files("a.html", "b.html")));
      expect(actions.onDropRejected).toHaveBeenCalledTimes(1);
      expect(actions.onReplace).not.toHaveBeenCalled();
      fireEvent.dragOver(row, { dataTransfer: { types: ["text/plain"], files: [] } });
      expect(row.hasAttribute("data-drop-target")).toBe(false);
    });
  });

  describe("row contents", () => {
    it("shows at most three tags and the rest as +n", () => {
      renderTable([cockpit]);
      const row = rowOf("Tender cockpit");
      const chips = within(row).getAllByRole("button", { name: /^Filter by tag / });
      expect(chips.map((chip) => chip.textContent)).toEqual(["pitch", "dashboard", "sales"]);
      expect(within(row).getByText("+2")).toBeDefined();
    });

    it("marks the tag the list is filtered by", () => {
      renderTable([cockpit], { activeTag: "dashboard" });
      const chip = within(rowOf("Tender cockpit")).getByRole("button", { name: t.filterByTag.replace("{tag}", "dashboard") });
      expect(chip.getAttribute("aria-pressed")).toBe("true");
    });

    it("shows the owner by name, the viewer as You, and who changed it last", () => {
      renderTable([cockpit, foreign]);
      expect(within(rowOf("Tender cockpit")).getByText(t.you)).toBeDefined();
      // Ben changed the cockpit last; he also owns the deck.
      expect(within(rowOf("Tender cockpit")).getByText("Ben Builder")).toBeDefined();
      expect(within(rowOf("q3-deck")).getByText("Ben Builder")).toBeDefined();
    });

    it("offers a direct editor only to managers of login-required apps", () => {
      const empty = testItem("empty", "upload.htm");
      const { actions } = renderTable([empty, cockpit, template,
        testItem("private", "demo.html", { canManage: false }),
        testItem("public", "demo.html", { authMode: "public" }),
        testItem("protected", "demo.html", { authMode: "password" }),
      ]);
      expect(screen.getAllByRole("button", { name: /Link agent/ })).toHaveLength(1);
      fireEvent.click(screen.getByRole("button", { name: /Link agent empty/ }));
      expect(actions.onAgents).toHaveBeenCalledWith(empty);
      fireEvent.click(screen.getByRole("button", { name: /Manage agents Tender cockpit/ }));
      expect(actions.onAgents).toHaveBeenCalledWith(cockpit);
      expect(nav.push).not.toHaveBeenCalled();
    });

    it("shows the agent bound to an app's slot and the number of older versions", () => {
      const { actions } = renderTable([cockpit, template]);
      const row = rowOf("Tender cockpit");
      expect(within(row).getByText("Pitch agent")).toBeDefined();
      const versions = within(row).getByRole("button", { name: /2 older versions/ });
      fireEvent.click(versions);
      expect(actions.onVersions).toHaveBeenCalledWith(cockpit);
      expect(within(rowOf("Excel export")).queryByRole("button", { name: /older version/ })).toBeNull();
    });

    it("hints at artifacts not opened for 90+ days, and only at those", () => {
      renderTable([cockpit, template]);
      expect(within(rowOf("Excel export")).getByText(t.stale)).toBeDefined();
      expect(within(rowOf("Tender cockpit")).queryByText(t.stale)).toBeNull();
    });

    it("unfolds a detail with what uses the artifact — tools and agents, display only", () => {
      renderTable([cockpit]);
      const toggle = screen.getByRole("button", { name: `${t.showDetails}: Tender cockpit` });
      expect(toggle.getAttribute("aria-expanded")).toBe("false");
      fireEvent.click(toggle);
      const detail = document.querySelector("[data-artifact-detail]") as HTMLElement;
      expect(detail.textContent).toContain(`${t.usedBy} Excel export · Agent: Pitch agent`);
      expect(screen.getByRole("button", { name: `${t.hideDetails}: Tender cockpit` }).getAttribute("aria-controls")).toBe(detail.id);
      // All five tags are reachable here, and nothing in the detail edits "used by".
      expect(within(detail).getAllByRole("button", { name: /^Filter by tag / })).toHaveLength(5);
      expect(within(detail).queryByRole("textbox")).toBeNull();
      // Created date and file name live here now.
      expect(within(detail).getByText("index.html")).toBeDefined();
      expect(within(detail).getByText(t.columnCreated)).toBeDefined();
    });

    it("says so when nothing uses the artifact", () => {
      renderTable([foreign]);
      fireEvent.click(screen.getByRole("button", { name: `${t.showDetails}: q3-deck` }));
      expect(screen.getByText(t.usedByNone)).toBeDefined();
    });
  });

  describe("selection", () => {
    it("selects everything in view from the header, which is indeterminate for a partial selection", () => {
      const { onSelectAll } = renderTable([cockpit, template], { selected: new Set(["tender-cockpit"]) });
      const all = screen.getByRole("checkbox", { name: t.selectAllInView });
      expect(all.getAttribute("aria-checked")).toBe("mixed");
      expect(within(rowOf("Tender cockpit")).getByRole("checkbox").getAttribute("aria-checked")).toBe("true");
      fireEvent.click(all);
      expect(onSelectAll).toHaveBeenCalledWith(true);
    });

    it("is checked when every row is selected", () => {
      renderTable([cockpit, template], { selected: new Set(["tender-cockpit", "export-template"]) });
      expect(screen.getByRole("checkbox", { name: t.selectAllInView }).getAttribute("aria-checked")).toBe("true");
    });
  });
});
