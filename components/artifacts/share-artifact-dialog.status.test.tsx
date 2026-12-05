// @vitest-environment jsdom
// Uses the real useCompanionStatus hook and counts requests to the backend.
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import * as React from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { ConfigContext } from "@/components/shell/config-context";
import enMessages from "@/messages/en.json";

const mocks = vi.hoisted(() => ({
  create: vi.fn(),
  listByS3Key: vi.fn(),
  status: vi.fn(),
}));
vi.mock("@/lib/api/shared-artifacts", () => ({
  sharedArtifactsApi: { create: mocks.create, listByS3Key: mocks.listByS3Key, deleteByName: vi.fn() },
}));
vi.mock("@/lib/api/companion", async (orig) => ({
  ...(await orig<typeof import("@/lib/api/companion")>()),
  companionApi: { status: mocks.status },
}));
vi.mock("@/components/rbac", () => ({
  RBACControl: ({ onChange }: { onChange: (...args: unknown[]) => void }) => (
    <button type="button" onClick={() => onChange("teams", [], [], [{ id: "t1", rights: "read" }])}>
      pick team
    </button>
  ),
}));

import { UserContext } from "@/app/(application)/authenticated";

import { ShareArtifactDialog } from "./share-artifact-dialog";

const connected = { state: "connected", host: "cockpit.example.com", version: "1", checkedAt: "x" };

beforeEach(() => {
  Object.defineProperty(navigator, "clipboard", {
    value: { writeText: vi.fn().mockResolvedValue(undefined) },
    configurable: true,
  });
  mocks.listByS3Key.mockResolvedValue([]);
  mocks.create.mockResolvedValue({ name: "report-pdf" });
  mocks.status.mockResolvedValue(connected);
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function mount(superAdmin = true) {
  return render(
    <NextIntlClientProvider locale="en" messages={enMessages}>
      <UserContext.Provider value={{ user: { super_admin: superAdmin } }}>
        <ConfigContext.Provider value={{ entitlements: { rbac: true } } as any}>
          <ShareArtifactDialog open onOpenChange={() => {}} s3Key="files/report.pdf" />
        </ConfigContext.Provider>
      </UserContext.Provider>
    </NextIntlClientProvider>,
  );
}

describe("ShareArtifactDialog companion status", () => {
  test("opening the dialog as super admin makes one status request", async () => {
    mount();
    await screen.findByRole("button", { name: "Create link" });
    await waitFor(() => expect(mocks.status).toHaveBeenCalled());
    expect(mocks.status).toHaveBeenCalledTimes(1);
  });

  test("a non-super-admin makes no status request", async () => {
    mount(false);
    await screen.findByRole("button", { name: "Create link" });
    expect(mocks.status).not.toHaveBeenCalled();
  });
});
