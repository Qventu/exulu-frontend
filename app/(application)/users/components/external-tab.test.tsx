// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import enMessages from "@/messages/en.json";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/users",
}));

const usersMock = vi.fn();
vi.mock("../hooks", () => ({
  useUsersQuery: (...args: unknown[]) => usersMock(...args),
  useTeamsQuery: () => ({
    teams: [
      { id: "t1", name: "Porsche PCH" },
      { id: "external", name: "External" },
    ],
  }),
  useRemoveUsers: () => vi.fn(),
  useUpdateUser: () => vi.fn(),
  useInvalidateUserTokens: () => ({ invalidate: vi.fn(), pending: false }),
}));

const releasedMock = vi.fn();
vi.mock("@/lib/companion/use-companion", () => ({
  useReleasedArtifacts: (enabled: boolean) => releasedMock(enabled),
}));

vi.mock("./add-external-user-dialog", () => ({ AddExternalUserDialog: () => null }));
vi.mock("./reset-password-dialog", () => ({ ResetPasswordDialog: () => null }));
vi.mock("@/components/widgets/role-selector", () => ({
  RoleSelector: () => <div data-testid="role-selector" />,
}));
vi.mock("@/components/widgets/team-selector", () => ({
  TeamSelector: ({ excludeNames }: { excludeNames?: string[] }) => (
    <div data-testid="team-selector" data-exclude={(excludeNames ?? []).join(",")} />
  ),
}));

import { ExternalTab } from "./external-tab";

const user = (over: Record<string, unknown>) => ({
  id: 1,
  email: "x@y.z",
  type: "external",
  last_used: null,
  team: "t1",
  ...over,
});

const show = (viewerIsSuperAdmin: boolean) =>
  render(
    <NextIntlClientProvider locale="en" messages={enMessages}>
      <ExternalTab
        viewerId={99}
        viewerIsSuperAdmin={viewerIsSuperAdmin}
        addOpen={false}
        onAddOpenChange={() => {}}
      />
    </NextIntlClientProvider>,
  );

beforeEach(() => {
  window.matchMedia ??= ((query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
    onchange: null,
  })) as unknown as typeof window.matchMedia;
  usersMock.mockReturnValue({
    users: [
      user({ id: 1, email: "sea-cockpit-pch", team: "t1" }),
      user({ id: 2, email: "guest@example.com", team: "external" }),
    ],
    pageInfo: { pageCount: 1, itemCount: 2, currentPage: 1, hasPreviousPage: false, hasNextPage: false },
    loading: false,
    error: undefined,
    refetch: vi.fn(),
    setPage: vi.fn(),
  });
  releasedMock.mockReturnValue({
    items: [{ name: "Sea cockpit", teams: [{ id: "t1", name: "Porsche PCH", users: 1 }] }],
    loading: false,
    error: null,
    refetch: vi.fn(),
  });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("ExternalTab", () => {
  it("lists the account with its team name and Never when never used", () => {
    show(true);
    expect(screen.getAllByText("Porsche PCH").length > 0).toBe(true);
    expect(screen.getAllByText("sea-cockpit-pch").length > 0).toBe(true);
    expect(screen.getAllByText("Never").length > 0).toBe(true);
  });

  it("queries the external scope", () => {
    show(true);
    expect(usersMock.mock.calls[0][1]).toBe("external");
  });

  it("lists a self-registered guest in the external team", () => {
    show(true);
    expect(screen.getAllByText("guest@example.com").length > 0).toBe(true);
  });

  it("shows released artifacts to super admins", () => {
    show(true);
    expect(screen.getByText("Released artifacts")).toBeTruthy();
    expect(screen.getByText("Sea cockpit")).toBeTruthy();
    expect(releasedMock).toHaveBeenCalledWith(true);
  });

  it("hides the released artifacts column for everyone else", () => {
    show(false);
    expect(screen.queryByText("Released artifacts")).toBeNull();
    expect(releasedMock).toHaveBeenCalledWith(false);
  });

  it("opens the real panel without role selector and super-admin toggle", () => {
    show(true);
    fireEvent.click(screen.getAllByText("sea-cockpit-pch")[0]);
    expect(screen.getByTestId("team-selector")).toBeTruthy();
    expect(screen.queryByTestId("role-selector")).toBeNull();
    expect(screen.queryByRole("switch")).toBeNull();
  });

  it("excludes the external team from new choices, except for an account already in it", () => {
    show(true);
    fireEvent.click(screen.getAllByText("sea-cockpit-pch")[0]);
    expect(screen.getByTestId("team-selector").getAttribute("data-exclude")).toBe("external");
    cleanup();
    show(true);
    fireEvent.click(screen.getAllByText("guest@example.com")[0]);
    expect(screen.getByTestId("team-selector").getAttribute("data-exclude")).toBe("");
  });
});
