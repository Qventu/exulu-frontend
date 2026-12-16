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

import { UserContext } from "@/app/(application)/authenticated";
import { COLLAPSED_STORAGE_KEY, type Folder } from "@/lib/knowledge/folders";
import enMessages from "@/messages/en.json";

/**
 * The folder sections the Knowledge list grows once an admin has created
 * folders: one header per folder with its count, a chevron that collapses the
 * section, the flat list search falls back to, and the two affordances only a
 * super admin gets. The data layer is mocked (this is the grouping and the
 * gating, including how item shortcuts sit alongside the list).
 */

const data = vi.hoisted(() => ({
  rows: [
    {
      id: "c1",
      name: "Tender documents",
      managed: false,
      agents: ["Knowledge Explorer", "Operations", "Product Support"].map(
        (name, id) => ({ id: String(id), name }),
      ),
    },
    { id: "c2", name: "Pricing sheets" },
    { id: "c3", name: "Product manuals" },
  ],
  favouriteIds: [] as string[],
  recentIds: [] as string[],
  toggleFavorite: vi.fn().mockResolvedValue(undefined),
  folders: [] as Folder[],
  /** The `context_folders` schema gate (queries.ts). */
  supported: true,
  foldersLoading: false,
  foldersError: undefined as unknown,
  updateFolder: vi.fn(),
  moveContext: vi.fn(),
}));

const toasts = vi.hoisted(() => ({ error: vi.fn() }));

vi.mock("sonner", () => ({
  toast: { error: toasts.error, success: vi.fn(), message: vi.fn() },
}));

vi.mock("../hooks", () => ({
  useContextLibrary: () => ({
    rows: data.rows,
    loading: false,
    error: undefined,
  }),
  useContextItemFavourites: () => ({
    favouriteIds: data.favouriteIds,
    isFavorite: (id: string) => data.favouriteIds.includes(id),
    toggleFavorite: data.toggleFavorite,
  }),
  useRecentlyViewedItems: () => ({ recentIds: data.recentIds }),
  useResolvedPinnedItems: (ids: string[]) => ({
    items: ids.map((globalId) => {
      const [contextId, itemId] = globalId.split("/");
      return { contextId, itemId, globalId, name: `Item ${itemId}` };
    }),
  }),
  useContextIcons: () => ({
    icons: {},
    loading: false,
    saving: false,
    setIcon: vi.fn(),
  }),
  useContextFolders: () => ({
    folders: data.folders,
    supported: data.supported,
    loading: data.foldersLoading,
    error: data.foldersError,
    refetch: vi.fn(),
    createFolder: vi.fn(),
    updateFolder: data.updateFolder,
    deleteFolder: vi.fn(),
    moveContext: data.moveContext,
  }),
}));

vi.mock("./knowledge-base-action", () => ({ KnowledgeBaseAction: () => null }));

// Imported after the mocks (vi.mock is hoisted) so the page picks them up.
import { ContextLibrary } from "./context-library";

const FOLDERS: Folder[] = [
  {
    id: "f1",
    name: "Tenders",
    description: "Everything we bid on",
    icon: "books",
    sort_order: 1,
    context_ids: ["c1", "c2"],
  },
  {
    id: "f2",
    name: "Products",
    description: null,
    icon: null,
    sort_order: 2,
    context_ids: ["c3"],
  },
];

function renderLibrary(
  user: { super_admin: boolean } = { super_admin: true },
  grouped = true,
) {
  const library = () => (
    <NextIntlClientProvider locale="en" messages={enMessages}>
      <UserContext.Provider value={{ user }}>
        <ContextLibrary />
      </UserContext.Provider>
    </NextIntlClientProvider>
  );
  const view = render(library());
  const toggle = screen.queryByRole("button", { name: "Show grouped list" });
  if (grouped && toggle) fireEvent.click(toggle);
  return { ...view, refresh: () => view.rerender(library()) };
}

describe("Knowledge folder sections", () => {
  beforeEach(() => {
    data.favouriteIds = [];
    data.recentIds = [];
    data.toggleFavorite.mockClear();
    data.folders = FOLDERS;
    data.supported = true;
    data.foldersLoading = false;
    data.foldersError = undefined;
    data.moveContext.mockReset();
    data.updateFolder.mockReset();
    history.replaceState(null, "", "/data");
    toasts.error.mockReset();
    window.localStorage.clear();
  });

  afterEach(cleanup);

  it("browses child folders and returns to root through the breadcrumb", () => {
    data.folders = [FOLDERS[0], { ...FOLDERS[1], parent_id: "f1" }];
    renderLibrary({ super_admin: false }, false);
    expect(screen.queryByRole("button", { name: "Open Products" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Open Tenders" }));
    expect(location.search).toContain("folder=f1");
    expect(screen.getByText("Pricing sheets")).toBeTruthy();
    const preview = screen.getByRole("link", { name: "Product manuals" });
    expect(preview.getAttribute("href")).toBe("/data/c3");
    expect(preview.getAttribute("draggable")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Open Products" }));
    expect(screen.getByText("Product manuals")).toBeTruthy();
    expect(screen.queryByText("Pricing sheets")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Tenders" }));
    fireEvent.click(screen.getByRole("button", { name: "Knowledge bases" }));
    expect(location.search).toBe("");
    expect(screen.queryByRole("button", { name: "New folder" })).toBeNull();
  });
  it("previews the latest three visible members and opens the complete folder", () => {
    data.rows.push({ id: "c4", name: "Contract terms" });
    try {
      data.folders = [
        {
          ...FOLDERS[0],
          context_ids: ["c2", "c4", "c3", "c1", "missing", "c1"],
        },
      ];
      renderLibrary({ super_admin: true }, false);
      const tile = within(
        screen.getByRole("button", { name: "Open Tenders" }).parentElement!,
      );
      expect(tile.getAllByRole("link").map((link) => link.textContent)).toEqual(
        ["Tender documents", "Product manuals", "Contract terms"],
      );
      expect(tile.getByText("4 knowledge bases")).toBeTruthy();
      fireEvent.click(tile.getByRole("button", { name: "+1 more" }));
      expect(location.search).toContain("folder=f1");
      expect(screen.getByRole("link", { name: "Pricing sheets" })).toBeTruthy();
    } finally {
      data.rows.pop();
    }
  });

  it("moves a preview link between folders and refreshes both previews", async () => {
    data.moveContext.mockImplementationOnce(() => {
      data.folders = [
        { ...FOLDERS[0], context_ids: ["c1"] },
        { ...FOLDERS[1], context_ids: ["c3", "c2"] },
      ];
    });
    const { refresh } = renderLibrary({ super_admin: true }, false);
    const tile = (name: string) =>
      within(
        screen.getByRole("button", { name: "Open " + name }).parentElement!,
      );
    const source = tile("Tenders").getByRole("link", {
      name: "Pricing sheets",
    });
    const dataTransfer = { setData: vi.fn(), clearData: vi.fn() };
    fireEvent.dragStart(source, { dataTransfer });
    fireEvent.drop(screen.getByRole("button", { name: "Open Products" }), {
      dataTransfer,
    });
    expect(data.moveContext).toHaveBeenCalledWith("c2", "f2");
    // A hook refetch rerenders the library with the new memberships.
    refresh();
    await waitFor(() =>
      expect(tile("Tenders").queryByText("Pricing sheets")).toBeNull(),
    );
    expect(tile("Products").getAllByRole("link")[0].textContent).toBe(
      "Pricing sheets",
    );
  });

  it("drops a base or a folder on another folder, ignoring external and invalid drops", async () => {
    data.folders = [{ ...FOLDERS[0], context_ids: [] }, FOLDERS[1]];
    renderLibrary({ super_admin: true }, false);
    const dataTransfer = { setData: vi.fn(), clearData: vi.fn() };
    const target = screen.getByRole("button", { name: "Open Products" });
    const source = screen.getByRole("link", { name: "Tender documents" });
    fireEvent.drop(target, { dataTransfer });
    expect(data.moveContext).not.toHaveBeenCalled();
    fireEvent.dragStart(source, { dataTransfer });
    fireEvent.dragOver(target, { dataTransfer });
    fireEvent.drop(target, { dataTransfer });
    expect(data.moveContext).toHaveBeenCalledWith("c1", "f2");
    const folder = screen.getByRole("button", { name: "Open Tenders" });
    fireEvent.dragStart(folder, { dataTransfer });
    fireEvent.drop(folder, { dataTransfer });
    expect(data.updateFolder).not.toHaveBeenCalled();
    fireEvent.drop(target, { dataTransfer });
    expect(data.updateFolder).toHaveBeenCalledWith("f1", { parent_id: "f2" });
  });

  it("keeps folder targets stable for filtered results and ignores cancelled drags", async () => {
    renderLibrary({ super_admin: true }, false);
    fireEvent.change(screen.getByRole("searchbox"), {
      target: { value: "manuals" },
    });
    await waitFor(() =>
      expect(screen.queryByText("Pricing sheets")).toBeNull(),
    );
    const target = screen.getByRole("button", { name: "Open Tenders" });
    const source = screen.getByRole("link", { name: "Product manuals" });
    const grip = within(source).getByTitle("Move Product manuals to a folder");
    const dataTransfer = {
      setData: vi.fn(),
      clearData: vi.fn(),
      setDragImage: vi.fn(),
    };
    fireEvent.dragStart(grip, { dataTransfer });
    expect(dataTransfer.setDragImage.mock.calls[0][0].textContent).toBe(
      "Product manuals",
    );
    expect(fireEvent.dragEnter(target, { dataTransfer })).toBe(false);
    fireEvent.dragEnd(source);
    expect(fireEvent.dragEnter(target, { dataTransfer })).toBe(true);
    expect(data.moveContext).not.toHaveBeenCalled();
    fireEvent.dragStart(grip, { dataTransfer });
    fireEvent.drop(target, { dataTransfer });
    expect(data.moveContext).toHaveBeenCalledWith("c3", "f1");
    await waitFor(() => {
      for (const [image] of dataTransfer.setDragImage.mock.calls) {
        expect(image.isConnected).toBe(false);
      }
    });
  });

  it("only offers drag handles when the user can organize folders", () => {
    renderLibrary({ super_admin: false });
    expect(screen.queryByTitle("Move Tender documents to a folder")).toBeNull();
    const source = screen.getByRole("link", { name: "Tender documents" });
    fireEvent.dragStart(source);
    fireEvent.drop(screen.getByRole("button", { name: "Products" }));
    expect(data.moveContext).not.toHaveBeenCalled();
  });

  it("keeps the first agent and count compact and links to all connected agents", () => {
    renderLibrary();
    const link = screen.getByRole("link", {
      name: "Agents · Knowledge Explorer, Operations, Product Support",
    });
    expect(link.getAttribute("href")).toBe("/data/c1?tab=agents");
    expect(within(link).getByText("Knowledge Explorer")).toBeTruthy();
    expect(within(link).getByText("+2")).toBeTruthy();
    fireEvent.focus(link);
    const tooltip = screen.getByRole("tooltip");
    for (const agent of data.rows[0].agents!)
      expect(within(tooltip).getByText(agent.name)).toBeTruthy();
  });

  it("keeps item shortcuts above the library while filtering and hides code badges", () => {
    data.favouriteIds = ["c1/a"];
    data.recentIds = ["c2/b"];
    renderLibrary();
    const search = screen.getByRole("searchbox");
    for (const name of ["Favourites", "Recently viewed"]) {
      const section = screen.getByRole("region", { name });
      expect(
        section.compareDocumentPosition(search) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    }
    expect(screen.queryByTitle("Schema managed in code")).toBeNull();
    expect(screen.queryByText("Code", { selector: "span" })).toBeNull();
    fireEvent.change(search, { target: { value: "manuals" } });
    expect(
      screen
        .getByRole("link", { name: "Item a Tender documents" })
        .getAttribute("href"),
    ).toBe("/data/c1/items/a");
    expect(
      screen.getByRole("link", { name: "Item b Pricing sheets" }),
    ).toBeTruthy();
  });

  it("lets users expand a long favourites list and star items independently of navigation", () => {
    data.favouriteIds = ["c1/a", "c1/b", "c1/c"];
    renderLibrary();
    const favourites = within(
      screen.getByRole("region", { name: "Favourites" }),
    );
    expect(
      screen.queryByRole("region", { name: "Recently viewed" }),
    ).toBeNull();
    expect(favourites.getAllByRole("link")).toHaveLength(2);
    fireEvent.click(favourites.getByRole("button", { name: "Show all (3)" }));
    expect(favourites.getAllByRole("link")).toHaveLength(3);
    const star = favourites.getAllByRole("button", {
      name: "Remove from favourites",
    })[2];
    expect(star.closest("a")).toBeNull();
    fireEvent.click(star);
    expect(data.toggleFavorite).toHaveBeenCalledWith("c1/c");
    fireEvent.click(favourites.getByRole("button", { name: "Show less" }));
    expect(favourites.getAllByRole("link")).toHaveLength(2);
  });

  it("renders one header per folder, with the folder's context count", () => {
    renderLibrary();

    expect(screen.getByRole("heading", { name: "Tenders" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Products" })).toBeTruthy();
    expect(screen.getByText("2 contexts")).toBeTruthy();
    expect(screen.getByText("1 context")).toBeTruthy();

    // Every context is in a folder, so there is no Ungrouped section.
    expect(screen.queryByRole("heading", { name: "Ungrouped" })).toBeNull();
    // The container (and its demo id) is unchanged.
    expect(
      document.querySelector('[data-demo-id="knowledge-contexts"]'),
    ).toBeTruthy();
  });

  it("collapses a section's rows behind its chevron, and leaves the others alone", () => {
    renderLibrary();

    const collapse = screen.getByRole("button", { name: "Collapse Tenders" });
    expect(collapse.getAttribute("aria-expanded")).toBe("true");

    fireEvent.click(collapse);

    expect(screen.queryByText("Tender documents")).toBeNull();
    expect(screen.queryByText("Pricing sheets")).toBeNull();
    const expand = screen.getByRole("button", { name: "Expand Tenders" });
    expect(expand.getAttribute("aria-expanded")).toBe("false");

    // Only the clicked section collapsed; its header (and count) stays.
    expect(screen.getByText("2 contexts")).toBeTruthy();
    expect(screen.getByText("Product manuals")).toBeTruthy();

    fireEvent.click(expand);
    expect(screen.getByText("Tender documents")).toBeTruthy();
  });

  it("remembers a collapsed section in this browser", () => {
    const first = renderLibrary();
    fireEvent.click(screen.getByRole("button", { name: "Collapse Tenders" }));

    expect(
      JSON.parse(window.localStorage.getItem(COLLAPSED_STORAGE_KEY) ?? "[]"),
    ).toEqual(["f1"]);

    // A fresh mount (a reload, as far as the page is concerned) reads it back.
    first.unmount();
    renderLibrary();

    expect(
      screen
        .getByRole("button", { name: "Expand Tenders" })
        .getAttribute("aria-expanded"),
    ).toBe("false");
    expect(screen.queryByText("Tender documents")).toBeNull();
    expect(screen.getByText("Product manuals")).toBeTruthy();
  });

  it("falls back to the flat list while a search term is set", async () => {
    renderLibrary();

    fireEvent.change(screen.getByRole("searchbox"), {
      target: { value: "manuals" },
    });

    await waitFor(() => {
      expect(screen.queryByRole("heading", { name: "Tenders" })).toBeNull();
    });
    expect(screen.queryByRole("heading", { name: "Products" })).toBeNull();
    expect(screen.queryByText("2 contexts")).toBeNull();
    // The rows the (mocked) search returned still render, ungrouped.
    expect(screen.getByText("Product manuals")).toBeTruthy();
  });

  it("keeps the row move menu while a search term is set (admins only)", async () => {
    // Searching flattens the list, but filing a context you just found is the
    // natural next click — the rows keep their move menu.
    const admin = renderLibrary({ super_admin: true });
    fireEvent.change(screen.getByRole("searchbox"), {
      target: { value: "manuals" },
    });
    await waitFor(() => {
      expect(screen.queryByRole("heading", { name: "Tenders" })).toBeNull();
    });
    expect(
      screen.getAllByRole("button", { name: /to a folder$/ }),
    ).toHaveLength(1);
    expect(screen.getByText("Product manuals")).toBeTruthy();
    expect(screen.queryByText("Pricing sheets")).toBeNull();

    admin.unmount();
    renderLibrary({ super_admin: false });
    fireEvent.change(screen.getByRole("searchbox"), {
      target: { value: "manuals" },
    });
    await waitFor(() => {
      expect(screen.queryByRole("heading", { name: "Tenders" })).toBeNull();
    });
    expect(
      screen.queryAllByRole("button", { name: /to a folder$/ }),
    ).toHaveLength(0);
  });

  it("renders the flat list when no folders exist, with nowhere to move a row", () => {
    data.folders = [];
    renderLibrary();

    expect(screen.queryByRole("heading", { name: "Ungrouped" })).toBeNull();
    expect(screen.getByText("Tender documents")).toBeTruthy();
    // A move menu whose only option is "Ungrouped" moves nothing.
    expect(
      screen.queryAllByRole("button", { name: /to a folder$/ }),
    ).toHaveLength(0);
    // The way to get the first folder is still one click away.
    expect(screen.getByRole("button", { name: "New folder" })).toBeTruthy();
  });

  it("paints the list once, already grouped, rather than reflowing into sections", () => {
    // The contexts are in; the folders are not. A flat list here would
    // rearrange itself into sections a moment later.
    data.foldersLoading = true;
    const loadingView = renderLibrary();

    expect(screen.queryByText("Tender documents")).toBeNull();
    expect(screen.queryByRole("heading", { name: "Tenders" })).toBeNull();
    expect(document.querySelector('[aria-busy="true"]')).toBeTruthy();

    loadingView.unmount();
    data.foldersLoading = false;
    renderLibrary();

    expect(screen.getByRole("heading", { name: "Tenders" })).toBeTruthy();
    expect(screen.getByText("Tender documents")).toBeTruthy();
  });

  it("reveals the move trigger the way the OverflowMenu primitive does (T7)", () => {
    renderLibrary();
    const [trigger] = screen.getAllByRole("button", { name: /to a folder$/ });

    // Hidden ONLY on hover-capable fine-pointer devices; on touch it stays
    // visible, and it comes back on row hover, row focus or its own focus.
    expect(trigger.className).toContain(
      "[@media(hover:hover)_and_(pointer:fine)]:opacity-0",
    );
    expect(trigger.className).toContain("group-hover:opacity-100");
    expect(trigger.className).toContain("group-focus-within:opacity-100");
    expect(trigger.className).toContain("focus-visible:opacity-100");
    expect(trigger.className).toContain("size-8");
  });

  it("renders exactly as today while the backend has no folders table", () => {
    // Folders present in the hook's reply, but the schema gate is closed:
    // the page must not group, manage or move.
    data.supported = false;
    renderLibrary({ super_admin: true });

    expect(screen.queryByRole("button", { name: "New folder" })).toBeNull();
    expect(
      screen.queryAllByRole("button", { name: /to a folder$/ }),
    ).toHaveLength(0);
    expect(screen.queryByRole("heading", { name: "Tenders" })).toBeNull();
    expect(screen.getByText("Tender documents")).toBeTruthy();
  });

  it("tells a super admin once when the folders could not be loaded", () => {
    data.foldersError = new Error("context_folders does not exist");
    const admin = renderLibrary({ super_admin: true });

    expect(toasts.error).toHaveBeenCalledTimes(1);
    expect(toasts.error).toHaveBeenCalledWith("Folders could not be loaded.");

    // A re-render (typing in the search box) must not toast again.
    fireEvent.change(screen.getByRole("searchbox"), {
      target: { value: "manuals" },
    });
    expect(toasts.error).toHaveBeenCalledTimes(1);

    // Everyone else gets the flat list, silently.
    admin.unmount();
    toasts.error.mockReset();
    renderLibrary({ super_admin: false });
    expect(toasts.error).not.toHaveBeenCalled();
  });

  it("gives super admins the manage button and a move menu per row", () => {
    renderLibrary({ super_admin: true });

    expect(screen.getByRole("button", { name: "New folder" })).toBeTruthy();
    expect(
      screen.getAllByRole("button", { name: /to a folder$/ }),
    ).toHaveLength(3);
  });

  it("shows everyone else the grouping read-only", () => {
    renderLibrary({ super_admin: false });

    expect(screen.getByRole("heading", { name: "Tenders" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "New folder" })).toBeNull();
    expect(
      screen.queryAllByRole("button", { name: /to a folder$/ }),
    ).toHaveLength(0);
  });
});
