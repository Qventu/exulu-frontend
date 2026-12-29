// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import enMessages from "@/messages/en.json";

import { groupArtifacts, type GroupBy, type SortState, type ViewLabels } from "../artifact-view";
import type { ArtifactListItem } from "../items";
import { testItem } from "../test-item";
import type { ArtifactRowActions } from "./artifact-row";

/**
 * The table: sections, sortable headers, selection, one-line rows that open
 * on click without swallowing their controls, the "…" menu (details, agent
 * linking), the template download, drag-and-drop replace, the row detail.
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
/** Opens the row's "…" menu (Radix opens on Enter) and returns it. */
const openMenu = (title: string) => {
  fireEvent.keyDown(within(rowOf(title)).getByRole("button", { name: `${t.moreActions}: ${title}` }), { key: "Enter" });
  return screen.getByRole("menu");
};
/** The labels in a row's menu; leaves the menu closed. */
const menuLabels = (title: string) => {
  const menu = openMenu(title);
  const names = within(menu).getAllByRole("menuitem").map((item) => item.textContent);
  fireEvent.keyDown(menu, { key: "Escape" });
  return names;
};
const choose = (title: string, label: string) => fireEvent.click(within(openMenu(title)).getByRole("menuitem", { name: label }));
const detail = () => document.querySelector("[data-artifact-detail]") as HTMLElement | null;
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
    it("exposes the sort on the three visible headers", () => {
      const sort: SortState = { key: "lastOpenedAt", dir: "desc" };
      const { onSort } = renderTable([cockpit], { sort });
      const header = (name: string) => screen.getByRole("columnheader", { name });
      expect(header(t.columnLastOpened).getAttribute("aria-sort")).toBe("descending");
      for (const name of [t.columnName, t.columnOwner]) expect(header(name).getAttribute("aria-sort")).toBe("none");
      // Type, modified and opens are sorted from the toolbar menu, not from a header.
      for (const name of [t.columnType, t.columnModified, t.columnOpens]) expect(screen.queryByRole("columnheader", { name })).toBeNull();
      // Access is a column, not a sort.
      expect(header(t.columnAccess).hasAttribute("aria-sort")).toBe(false);
      fireEvent.click(within(header(t.columnOwner)).getByRole("button"));
      expect(onSort).toHaveBeenCalledWith("owner");
    });

    it("shows Last modified instead of Last opened on a legacy backend", () => {
      const { onSort } = renderTable([cockpit], { legacy: true });
      expect(screen.queryByRole("columnheader", { name: t.columnLastOpened })).toBeNull();
      expect(screen.queryByRole("columnheader", { name: t.columnOpens })).toBeNull();
      fireEvent.click(within(screen.getByRole("columnheader", { name: t.columnModified })).getByRole("button"));
      expect(onSort).toHaveBeenCalledWith("updatedAt");
    });
  });

  describe("opening", () => {
    it("opens the artifact on a click anywhere in the row, and has a real link for the keyboard", () => {
      renderTable([cockpit]);
      const link = screen.getByRole("link", { name: `${t.open}: Tender cockpit` });
      expect(link.getAttribute("href")).toBe("/artifacts/open/tender-cockpit");
      fireEvent.click(within(rowOf("Tender cockpit")).getByText(t.you));
      expect(nav.push).toHaveBeenCalledWith("/artifacts/open/tender-cockpit");
      // No separate Open button.
      expect(screen.queryByRole("button", { name: t.open })).toBeNull();
    });

    it("does not open when a control in the row is used", () => {
      const { onSelect, onToggleFavorite } = renderTable([cockpit]);
      const row = rowOf("Tender cockpit");
      fireEvent.click(within(row).getByRole("checkbox", { name: t.selectArtifact.replace("{name}", "Tender cockpit") }));
      expect(onSelect).toHaveBeenCalledWith("tender-cockpit", true);
      fireEvent.click(within(row).getByRole("button", { name: t.favorite }));
      expect(onToggleFavorite).toHaveBeenCalledWith("tender-cockpit");
      fireEvent.click(within(row).getByRole("button", { name: `${t.moreActions}: Tender cockpit` }));
      // A click in the padding of the checkbox or actions cell is not an open either.
      fireEvent.click(within(row).getByRole("checkbox").closest("td")!);
      fireEvent.click(row.querySelector("td.library-actions")!);
      expect(nav.push).not.toHaveBeenCalled();
    });
  });

  describe("templates", () => {
    it("offers Download as an icon in the row and Replace file in the menu", () => {
      const { actions } = renderTable([template, foreignTemplate, cockpit]);
      const row = rowOf("Excel export");
      fireEvent.click(within(row).getByRole("button", { name: `${t.download}: Excel export` }));
      expect(actions.onDownload).toHaveBeenCalledWith(template);
      expect(within(row).queryByRole("button", { name: `${t.replaceFile}: Excel export` })).toBeNull();
      expect(nav.push).not.toHaveBeenCalled();
      choose("Excel export", t.replaceFile);
      expect(actions.onReplace).toHaveBeenCalledWith(template);

      expect(within(rowOf("letterhead")).getByRole("button", { name: `${t.download}: letterhead` })).toBeDefined();
      expect(menuLabels("letterhead")).not.toContain(t.replaceFile);
      // An app has no download in its row.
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
    it("keeps the row to title, state and the bound agent", () => {
      renderTable([cockpit, template]);
      const row = rowOf("Tender cockpit");
      expect(within(row).getByRole("link", { name: `${t.open}: Tender cockpit` }).className).toContain("truncate");
      expect(within(row).getByText("Pitch agent")).toBeDefined();
      // Description, tags, versions and the stale note live in the detail.
      expect(within(row).queryByText("Every open tender at a glance")).toBeNull();
      expect(within(row).queryByRole("button", { name: /^Filter by tag / })).toBeNull();
      expect(within(row).queryByRole("button", { name: /older version/ })).toBeNull();
      expect(within(rowOf("Excel export")).queryByText(t.stale)).toBeNull();
      expect(within(rowOf("Excel export")).queryByText("pitch-matrix.xlsx")).toBeNull();
    });

    it("keeps the Expired badge whole next to a long title", () => {
      const long = testItem("old", "old.html", { title: "A very long title ".repeat(12).trim(), expired: true });
      renderTable([long]);
      const row = rowOf(long.displayTitle);
      // The badge (icon + label) never shrinks; the title beside it does.
      expect(within(row).getByText(t.expired).parentElement!.className).toContain("shrink-0");
      expect(within(row).getByRole("link").getAttribute("title")).toBe(long.displayTitle);
    });

    it("shows the first bound agent and counts the rest", () => {
      const multi = testItem("multi", "app.html", {
        agentSlots: [
          { key: "a", agentName: "Alpha" },
          { key: "b", agentName: "Beta" },
          { key: "c", agentName: null },
        ],
      });
      renderTable([multi]);
      const row = rowOf("multi");
      expect(within(row).getByText("Alpha")).toBeDefined();
      expect(within(row).getByText("+2")).toBeDefined();
      expect(within(row).queryByText("Beta")).toBeNull();
    });

    it("shows access as a labelled icon", () => {
      renderTable([cockpit, testItem("public", "demo.html", { authMode: "public" }), testItem("protected", "demo.html", { authMode: "password" })]);
      const access = (title: string) => rowOf(title).querySelector("td.library-access") as HTMLElement;
      const cases = [
        ["Tender cockpit", t.accessLogin],
        ["public", t.accessPublic],
        ["protected", t.accessPassword],
      ] as const;
      for (const [title, label] of cases) {
        expect(within(access(title)).getByText(label).className).toContain("sr-only");
        expect(access(title).querySelector("[title]")?.getAttribute("title")).toBe(label);
      }
    });

    it("shows the owner by name and the viewer as You", () => {
      renderTable([cockpit, foreign]);
      expect(within(rowOf("Tender cockpit")).getByText(t.you)).toBeDefined();
      // Who changed it last (Ben) is in the detail, not in the row.
      expect(within(rowOf("Tender cockpit")).queryByText("Ben Builder")).toBeNull();
      expect(within(rowOf("q3-deck")).getByText("Ben Builder")).toBeDefined();
    });
  });

  describe("menu", () => {
    it("unfolds the detail from the menu and folds it again", () => {
      renderTable([cockpit]);
      expect(detail()).toBeNull();
      choose("Tender cockpit", t.showDetails);
      const open = detail()!;
      expect(open.textContent).toContain(`${t.usedBy} Excel export · Agent: Pitch agent`);
      // All five tags are reachable here, and nothing in the detail edits "used by".
      expect(within(open).getAllByRole("button", { name: /^Filter by tag / })).toHaveLength(5);
      expect(within(open).queryByRole("textbox")).toBeNull();
      // File name, dates, usage, versions and who changed it last live here.
      expect(within(open).getByText("index.html")).toBeDefined();
      expect(within(open).getByText(t.columnCreated)).toBeDefined();
      expect(within(open).getByText(t.columnOpens)).toBeDefined();
      expect(open.textContent).toContain("Ben Builder");
      expect(within(open).getByRole("button", { name: t.versions })).toBeDefined();
      choose("Tender cockpit", t.hideDetails);
      expect(detail()).toBeNull();
    });

    it("moves focus into the detail it unfolds, so a screen reader hears what appeared", async () => {
      renderTable([cockpit]);
      choose("Tender cockpit", t.showDetails);
      // The detail is a group named by the artifact's title; focus lands on it instead of back on the menu button.
      const group = within(detail()!).getByRole("group", { name: "Tender cockpit" });
      await waitFor(() => expect(document.activeElement).toBe(group));
      // Folding it again hands focus back to the row's menu button.
      choose("Tender cockpit", t.hideDetails);
      await waitFor(() => expect(document.activeElement).toBe(within(rowOf("Tender cockpit")).getByRole("button", { name: `${t.moreActions}: Tender cockpit` })));
    });

    it("marks the tag the list is filtered by, and filters by a clicked one", () => {
      const { actions } = renderTable([cockpit], { activeTag: "dashboard" });
      choose("Tender cockpit", t.showDetails);
      const chip = (tag: string) => within(detail()!).getByRole("button", { name: t.filterByTag.replace("{tag}", tag) });
      expect(chip("dashboard").getAttribute("aria-pressed")).toBe("true");
      fireEvent.click(chip("pitch"));
      expect(actions.onTagClick).toHaveBeenCalledWith("pitch");
    });

    it("hints in the detail at artifacts not opened for 90+ days, and only at those", () => {
      renderTable([cockpit, template]);
      choose("Excel export", t.showDetails);
      expect(within(detail()!).getByText(t.stale)).toBeDefined();
      choose("Excel export", t.hideDetails);
      choose("Tender cockpit", t.showDetails);
      expect(within(detail()!).queryByText(t.stale)).toBeNull();
    });

    it("says so when nothing uses the artifact", () => {
      renderTable([foreign]);
      choose("q3-deck", t.showDetails);
      expect(screen.getByText(t.usedByNone)).toBeDefined();
    });

    it("offers agent linking only to managers of login-required apps", () => {
      const empty = testItem("empty", "upload.htm");
      const { actions } = renderTable([
        empty,
        cockpit,
        template,
        testItem("private", "demo.html", { canManage: false }),
        testItem("public", "demo.html", { authMode: "public" }),
        testItem("protected", "demo.html", { authMode: "password" }),
        testItem("archived", "demo.html", { archived: true }),
        testItem("expired", "demo.html", { expired: true }),
      ]);
      // No link in the row any more.
      expect(screen.queryByRole("button", { name: /Link agent|Manage agents/ })).toBeNull();
      for (const title of ["Excel export", "private", "public", "protected", "archived", "expired"]) {
        const names = menuLabels(title);
        expect(names).not.toContain(t.linkAgent);
        expect(names).not.toContain(t.manageAgents);
      }
      choose("empty", t.linkAgent);
      expect(actions.onAgents).toHaveBeenCalledWith(empty);
      choose("Tender cockpit", t.manageAgents);
      expect(actions.onAgents).toHaveBeenCalledWith(cockpit);
      expect(nav.push).not.toHaveBeenCalled();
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
