// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import enMessages from "@/messages/en.json";

const updateUser = vi.fn();
const invalidate = vi.fn();
vi.mock("../hooks", () => ({
  useUpdateUser: () => updateUser,
  useInvalidateUserTokens: () => ({ invalidate, pending: false }),
}));
vi.mock("@/app/(application)/authenticated", async () => {
  const React = await import("react");
  return { UserContext: React.createContext<unknown>(null) };
});
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("./reset-password-dialog", () => ({ ResetPasswordDialog: () => null }));
vi.mock("@/components/widgets/role-selector", () => ({
  RoleSelector: () => <div data-testid="role-selector" />,
}));
vi.mock("@/components/widgets/team-selector", () => ({
  TeamSelector: ({
    onChange,
    excludeNames,
  }: {
    onChange: (id: string) => void;
    excludeNames?: string[];
  }) => (
    <select
      aria-label="team"
      data-exclude={(excludeNames ?? []).join(",")}
      onChange={(e) => onChange(e.target.value)}
    >
      <option value="">-</option>
      <option value="t2">Other</option>
    </select>
  ),
}));

import { UserContext } from "@/app/(application)/authenticated";

import { UserDetailPanel } from "./user-detail-panel";

const user = { id: 7, email: "anna@porsche.de", team: "t1", role: "r-ext", super_admin: false };

const superAdminViewer = { id: 1, super_admin: true, role: null };

const show = (
  props: Record<string, unknown> = {},
  viewer: unknown = superAdminViewer,
) =>
  render(
    <NextIntlClientProvider locale="en" messages={enMessages}>
      <UserContext.Provider value={{ user: viewer }}>
        <UserDetailPanel
          user={user as never}
          viewerId={1}
          viewerIsSuperAdmin
          onDelete={async () => {}}
          onDeleted={() => {}}
          {...props}
        />
      </UserContext.Provider>
    </NextIntlClientProvider>,
  );

beforeEach(() => {
  updateUser.mockReset().mockResolvedValue({});
  invalidate.mockReset().mockResolvedValue(undefined);
});
afterEach(cleanup);

describe("UserDetailPanel variants", () => {
  it("internal (default): role selector and super-admin toggle are present", () => {
    show();
    expect(screen.getByTestId("role-selector")).toBeTruthy();
    expect(screen.getByRole("switch")).toBeTruthy();
  });

  it("external: neither role selector nor super-admin toggle", () => {
    show({ variant: "external" });
    expect(screen.queryByTestId("role-selector")).toBeNull();
    expect(screen.queryByRole("switch")).toBeNull();
  });

  it("external: changing the team sends only the team", async () => {
    show({ variant: "external", teamExcludeNames: ["external"] });
    const select = screen.getByLabelText("team");
    expect(select.getAttribute("data-exclude")).toBe("external");
    fireEvent.change(select, { target: { value: "t2" } });
    fireEvent.click(await screen.findByRole("button", { name: "Change team" }));
    await waitFor(() => expect(updateUser).toHaveBeenCalledTimes(1));
    expect(updateUser).toHaveBeenCalledWith({ id: 7, team: "t2" });
  });
});

describe("UserDetailPanel invalidate tokens", () => {
  const open = () =>
    fireEvent.click(screen.getByRole("button", { name: "Invalidate tokens" }));

  it("is shown for a super admin", () => {
    show();
    expect(screen.getByRole("button", { name: "Invalidate tokens" })).toBeTruthy();
  });

  it("is shown for a viewer whose role has users: write", () => {
    show({}, { id: 2, super_admin: false, role: { users: "write" } });
    expect(screen.getByRole("button", { name: "Invalidate tokens" })).toBeTruthy();
  });

  it("is hidden for a viewer with users: read only", () => {
    show({}, { id: 2, super_admin: false, role: { users: "read" } });
    expect(screen.queryByRole("button", { name: "Invalidate tokens" })).toBeNull();
  });

  it("is hidden for a viewer without a role", () => {
    show({}, { id: 2, super_admin: false, role: null });
    expect(screen.queryByRole("button", { name: "Invalidate tokens" })).toBeNull();
  });

  it("is never shown for an api row", () => {
    show({ user: { ...user, type: "api" } });
    expect(screen.queryByRole("button", { name: "Invalidate tokens" })).toBeNull();
  });

  it("names the user in the confirmation and invalidates by id on confirm", async () => {
    show();
    open();
    expect(await screen.findByText("Invalidate tokens of anna@porsche.de?")).toBeTruthy();
    const buttons = screen.getAllByRole("button", { name: "Invalidate tokens" });
    fireEvent.click(buttons[buttons.length - 1]);
    await waitFor(() => expect(invalidate).toHaveBeenCalledWith(7));
    expect(invalidate).toHaveBeenCalledTimes(1);
  });

  it("does not invalidate until confirmed", async () => {
    show();
    open();
    await screen.findByText("Invalidate tokens of anna@porsche.de?");
    expect(invalidate).not.toHaveBeenCalled();
  });
});
