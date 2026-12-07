// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import enMessages from "@/messages/en.json";

const updateUser = vi.fn();
vi.mock("../hooks", () => ({ useUpdateUser: () => updateUser }));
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

import { UserDetailPanel } from "./user-detail-panel";

const user = { id: 7, email: "anna@porsche.de", team: "t1", role: "r-ext", super_admin: false };

const show = (props: Record<string, unknown> = {}) =>
  render(
    <NextIntlClientProvider locale="en" messages={enMessages}>
      <UserDetailPanel
        user={user as never}
        viewerId={1}
        viewerIsSuperAdmin
        onDelete={async () => {}}
        onDeleted={() => {}}
        {...props}
      />
    </NextIntlClientProvider>,
  );

beforeEach(() => updateUser.mockReset().mockResolvedValue({}));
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
