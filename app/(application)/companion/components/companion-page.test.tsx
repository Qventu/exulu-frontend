// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import * as React from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { ConfigContext } from "@/components/shell/config-context";
import enMessages from "@/messages/en.json";

const hooks = vi.hoisted(() => ({ useCompanionStatus: vi.fn(), useReleasedArtifacts: vi.fn() }));
vi.mock("@/lib/companion/use-companion", () => hooks);
const api = vi.hoisted(() => ({ update: vi.fn() }));
vi.mock("@/lib/api/shared-artifacts", () => ({ sharedArtifactsApi: { update: api.update } }));
const toastMock = vi.hoisted(() => ({ error: vi.fn() }));
vi.mock("sonner", () => ({ toast: toastMock }));

import { CompanionPage } from "./companion-page";

const check = vi.fn();
const refetch = vi.fn();
const items = [{ name: "sea-cockpit-pch", teams: [{ id: "t1", name: "Sales", users: 3 }] }];

function mount(status: unknown, opts: { rbac?: boolean; items?: unknown; statusError?: Error | null } = {}) {
  const { rbac = true, statusError = null } = opts;
  hooks.useCompanionStatus.mockReturnValue({ status, loading: false, error: statusError, check });
  hooks.useReleasedArtifacts.mockReturnValue({ items: opts.items ?? items, loading: false, error: null, refetch });
  return render(
    <NextIntlClientProvider locale="en" messages={enMessages}>
      <ConfigContext.Provider value={{ entitlements: { rbac } } as any}>
        <CompanionPage />
      </ConfigContext.Provider>
    </NextIntlClientProvider>,
  );
}

const base = { host: "cockpit.example.com", version: "1.0", checkedAt: "2026-12-02T09:14:00Z" };

beforeEach(() => {
  check.mockReset();
  refetch.mockReset();
  api.update.mockReset();
  toastMock.error.mockReset();
});
afterEach(cleanup);

describe("CompanionPage", () => {
  test.each([
    [{ state: "not_configured" }, "./deploy.sh <hostname>"],
    [{ state: "unreachable", host: base.host, checkedAt: base.checkedAt }, "does not answer"],
    [{ state: "unreachable", host: base.host, checkedAt: base.checkedAt }, "same on both sides"],
    [{ state: "no_tunnel", ...base }, "cannot reach this instance"],
    [{ state: "connected", ...base }, "v1.0"],
  ])("state %j", (status, text) => {
    mount(status);
    expect(screen.getAllByText(text, { exact: false }).length).toBeGreaterThan(0);
  });

  test("connected heading shows the checked time", () => {
    const { container } = mount({ state: "connected", ...base });
    const text = container.querySelector("time")?.closest("span")?.textContent ?? "";
    expect(text).toMatch(/^Connected · cockpit\.example\.com · checked \S.* · v1\.0$/);
  });

  test("not_configured shows no released list", () => {
    mount({ state: "not_configured" });
    expect(screen.getByRole("link", { name: "Artifacts" }).getAttribute("href")).toBe("/artifacts");
    expect(screen.queryByText("Only what is in this list is reachable from outside.")).toBeNull();
  });

  test("Check connection bypasses the cache", () => {
    mount({ state: "connected", ...base });
    fireEvent.click(screen.getByRole("button", { name: "Check connection" }));
    expect(check).toHaveBeenCalledTimes(1);
  });

  test("released row offers the external URL and the team count", () => {
    mount({ state: "connected", ...base });
    expect(screen.getByText("Released externally (1)")).toBeTruthy();
    expect(screen.getByText("https://cockpit.example.com/artifacts/sea-cockpit-pch")).toBeTruthy();
    expect(screen.getByText("Team Sales (3 users)")).toBeTruthy();
  });

  test("empty list says so", () => {
    mount({ state: "connected", ...base }, { items: [] });
    expect(screen.getByText("Nothing is released externally.")).toBeTruthy();
  });

  test("Off clears the flag and reloads the list", async () => {
    api.update.mockResolvedValue({});
    mount({ state: "connected", ...base });
    fireEvent.click(screen.getByRole("button", { name: "Off" }));
    expect(screen.getByText("Stop external release of sea-cockpit-pch?")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Turn off" }));
    await waitFor(() => expect(refetch).toHaveBeenCalled());
    expect(api.update).toHaveBeenCalledWith("sea-cockpit-pch", { external_access: false });
  });

  test("a failing Off shows the backend text and keeps the list", async () => {
    api.update.mockRejectedValue(new Error("Forbidden"));
    mount({ state: "connected", ...base });
    fireEvent.click(screen.getByRole("button", { name: "Off" }));
    fireEvent.click(screen.getByRole("button", { name: "Turn off" }));
    await waitFor(() => expect(toastMock.error).toHaveBeenCalled());
    expect(JSON.stringify(toastMock.error.mock.calls[0])).toContain("Forbidden");
    expect(refetch).not.toHaveBeenCalled();
  });

  test("without the RBAC licence only one line is shown", () => {
    mount({ state: "connected", ...base }, { rbac: false });
    expect(screen.getByText("External release requires the RBAC licence.")).toBeTruthy();
    expect(screen.queryByText("Released externally (1)")).toBeNull();
  });

  test("a load failure offers retry", () => {
    mount(null, { statusError: new Error("x") });
    expect(screen.getByText("Could not load the companion status.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(check).toHaveBeenCalled();
  });
});
