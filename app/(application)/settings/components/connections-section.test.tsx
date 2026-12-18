// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ credentials: [] as unknown[] }));
vi.mock("@/lib/credentials", async (orig) => ({
  ...(await orig<typeof import("@/lib/credentials")>()),
  useStoredCredentials: () => ({ data: mocks.credentials, loading: false, error: null, refetch: vi.fn() }),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import en from "@/messages/en.json";

import { ConnectionsSection } from "./connections-section";

const row = (provider: string, label?: string) => ({
  provider,
  ...(label ? { label } : {}),
  authType: "oauth",
  createdAt: "2026-12-01T10:00:00.000Z",
  updatedAt: "2026-12-01T10:00:00.000Z",
});
const mount = () =>
  render(
    <NextIntlClientProvider locale="en" messages={en}>
      <ConnectionsSection />
    </NextIntlClientProvider>,
  );
afterEach(cleanup);

describe("ConnectionsSection", () => {
  it("shows the label (the connector's name) instead of the provider key", () => {
    mocks.credentials = [row("connector:11111111-1111-4111-8111-111111111111", "tracker"), row("moco", "moco")];
    mount();
    expect(screen.getByText("tracker")).toBeTruthy();
    expect(screen.queryByText(/connector:1111/)).toBeNull();
  });

  it("falls back to the provider key when a row has no label", () => {
    mocks.credentials = [row("jira")];
    mount();
    expect(screen.getByText("jira")).toBeTruthy();
  });
});
