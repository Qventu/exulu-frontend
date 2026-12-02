// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import * as React from "react";
import { afterEach, describe, expect, test, vi } from "vitest";

import { ConfigContext } from "@/components/shell/config-context";
import enMessages from "@/messages/en.json";

const hook = vi.hoisted(() => ({ useCompanionStatus: vi.fn() }));
vi.mock("@/lib/companion/use-companion", () => hook);

import { UserContext } from "@/app/(application)/authenticated";

import { ExternalReleaseField } from "./external-release-field";

afterEach(() => {
  cleanup();
  hook.useCompanionStatus.mockReset();
});

const connected = { status: { state: "connected", host: "cockpit.example.com", version: "1", checkedAt: "x" }, loading: false, error: null, check: () => {} };
const unreachable = { status: { state: "unreachable", host: "cockpit.example.com", checkedAt: "x" }, loading: false, error: null, check: () => {} };

function mount(opts: { superAdmin?: boolean; status?: unknown; rbac?: boolean; value?: boolean; blocker?: "needs_team" | null }) {
  const { superAdmin = true, status = connected, rbac = true, value = false, blocker = null } = opts;
  hook.useCompanionStatus.mockReturnValue(status);
  return render(
    <NextIntlClientProvider locale="en" messages={enMessages}>
      <UserContext.Provider value={{ user: { super_admin: superAdmin } }}>
        <ConfigContext.Provider value={{ entitlements: { rbac } } as any}>
          <ExternalReleaseField shareName="sea-cockpit-pch" value={value} onChange={() => {}} blocker={blocker} />
        </ConfigContext.Provider>
      </UserContext.Provider>
    </NextIntlClientProvider>,
  );
}

describe("ExternalReleaseField", () => {
  test("renders nothing for a non-super-admin and never enables the status request", () => {
    const { container } = mount({ superAdmin: false });
    expect(container.innerHTML).toBe("");
    expect(hook.useCompanionStatus.mock.calls.every((c) => c[0] === false)).toBe(true);
  });

  test("an unreachable server disables the switch and links to the settings", () => {
    mount({ status: unreachable });
    expect((screen.getByRole("switch") as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText("The companion server is not connected.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Open companion server settings" }).getAttribute("href")).toBe("/companion");
  });

  test("connected and on shows the external URL", () => {
    mount({ value: true });
    expect((screen.getByRole("switch") as HTMLButtonElement).disabled).toBe(false);
    expect(screen.getByText("Reachable outside your network at:")).toBeTruthy();
    expect(screen.getByText("https://cockpit.example.com/artifacts/sea-cockpit-pch")).toBeTruthy();
  });

  test("without the RBAC licence the switch is disabled and says why", () => {
    mount({ rbac: false });
    expect((screen.getByRole("switch") as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText("External release requires the RBAC licence.")).toBeTruthy();
  });

  test("a needs_team blocker is explained", () => {
    mount({ value: true, blocker: "needs_team" });
    expect(screen.getByText("External release requires at least one team under “Who can access”.")).toBeTruthy();
  });

  test("a non-super-admin still hears why saving is blocked, and that only a super admin can change the release", () => {
    mount({ superAdmin: false, value: true, blocker: "needs_team" });
    expect(screen.getByText("External release requires at least one team under “Who can access”.")).toBeTruthy();
    expect(screen.getByText("This artifact is released externally. Only a super admin can change that release.")).toBeTruthy();
    expect(screen.queryByRole("switch")).toBeNull();
    expect(hook.useCompanionStatus.mock.calls.every((c) => c[0] === false)).toBe(true);
  });

  test("a release can be switched off while the server is not connected, but not on", () => {
    mount({ status: unreachable, value: true });
    expect((screen.getByRole("switch") as HTMLButtonElement).disabled).toBe(false);
    cleanup();
    mount({ status: unreachable, value: false });
    expect((screen.getByRole("switch") as HTMLButtonElement).disabled).toBe(true);
  });
});
