// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, expect, it, vi } from "vitest";
import messages from "@/messages/en.json";
import { SavedWork } from "./saved-work";

const fixture = vi.hoisted(() => ({
  empty: false,
  error: false,
  set: vi.fn(async () => {}),
  retry: vi.fn(),
}));
vi.mock("@/hooks/use-favourite-agents", () => ({
  useFavouriteAgents: () => ({
    favouriteIds: ["a", "b"],
    favourites: fixture.empty
      ? []
      : [
          { id: "b", name: "Research", active: true },
          { id: "a", name: "Inactive", active: false },
        ],
  }),
}));
vi.mock("@/hooks/use-favourite-projects", () => ({
  useFavoriteProjects: () => ({
    favoriteIds: ["p"],
    favorites: fixture.empty ? [] : [{ id: "p", name: "Project A" }],
    error: fixture.error,
    retry: fixture.retry,
  }),
}));
vi.mock("@/hooks/use-shared-artifacts", async () => ({
  ...(await import("@/app/(application)/artifacts/favourites")),
  useFavoriteArtifacts: () => ({
    favoriteNames: fixture.empty ? [] : ["missing", "one", "two", "old", "archived", "three"],
    setFavourite: fixture.set,
  }),
  useSharedArtifacts: () => ({
    items: ["old", "archived", "two", "three", "one"].map((name) => ({
      name,
      displayTitle: "App " + name,
      description: "Description",
      expired: name === "old",
      archived: name === "archived",
      href: "/artifacts/open/" + name,
    })),
  }),
}));
afterEach(() => {
  cleanup();
  fixture.empty = false;
  fixture.error = false;
});
const show = () =>
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <SavedWork />
    </NextIntlClientProvider>,
  );
const routes = () => screen.queryAllByRole("link").map((link) => link.getAttribute("href"));
it("uses readable destinations in saved order and separates star clicks", () => {
  show();
  expect(routes()).toEqual([
    "/artifacts/open/one",
    "/artifacts/open/two",
    "/projects/p",
    "/chat/b/new",
  ]);
  fireEvent.click(screen.getByRole("button", { name: /Show all/ }));
  expect(routes()[2]).toBe("/artifacts/open/three");
  const star = screen.getByRole("button", { name: /Remove App one/ });
  expect(star.closest("a")).toBeNull();
  fireEvent.click(star);
  expect(fixture.set).toHaveBeenCalledWith("one", false);
});
it("offers discovery without stars, bypassing a default agent", () => {
  fixture.empty = true;
  show();
  expect(routes()).toEqual(["/artifacts", "/projects", "/chat?choose=1"]);
});
it("keeps valid groups available during partial failure", () => {
  fixture.error = true;
  show();
  fireEvent.click(screen.getByRole("button", { name: messages.home.saved.retry }));
  expect(fixture.retry).toHaveBeenCalled();
  expect(routes()).toContain("/chat/b/new");
});
