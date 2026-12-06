// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import * as React from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { ConfigContext } from "@/components/shell/config-context";
import enMessages from "@/messages/en.json";

const mocks = vi.hoisted(() => ({
  create: vi.fn(),
  listByS3Key: vi.fn(),
  useCompanionStatus: vi.fn(),
}));
vi.mock("@/lib/api/shared-artifacts", () => ({
  sharedArtifactsApi: { create: mocks.create, listByS3Key: mocks.listByS3Key, deleteByName: vi.fn() },
}));
vi.mock("@/lib/companion/use-companion", () => ({ useCompanionStatus: mocks.useCompanionStatus }));
vi.mock("@/components/rbac", () => ({
  RBACControl: ({ onChange }: { onChange: (...args: unknown[]) => void }) => (
    <button type="button" onClick={() => onChange("teams", [], [], [{ id: "t1", rights: "read" }])}>
      pick team
    </button>
  ),
}));

import { UserContext } from "@/app/(application)/authenticated";

import { ShareArtifactDialog } from "./share-artifact-dialog";

const clipboard = { writeText: vi.fn().mockResolvedValue(undefined) };

beforeEach(() => {
  Object.defineProperty(navigator, "clipboard", { value: clipboard, configurable: true });
  mocks.listByS3Key.mockResolvedValue([]);
  mocks.create.mockResolvedValue({ name: "report-pdf" });
  mocks.useCompanionStatus.mockReturnValue({
    status: { state: "connected", host: "cockpit.example.com", version: "1", checkedAt: "x" },
    loading: false,
    error: null,
    check: () => {},
  });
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

const createButton = () => screen.findByRole("button", { name: "Create link" }) as Promise<HTMLButtonElement>;

describe("ShareArtifactDialog external release", () => {
  test("releasing sends the flag and copies the external URL", async () => {
    mount();
    const create = await createButton();
    expect(create.disabled).toBe(false);
    fireEvent.click(screen.getByRole("switch"));
    expect(create.disabled).toBe(true);
    fireEvent.click(screen.getByText("pick team"));
    expect(create.disabled).toBe(false);
    fireEvent.click(create);

    await waitFor(() => expect(mocks.create).toHaveBeenCalled());
    expect(mocks.create).toHaveBeenCalledWith(
      expect.objectContaining({ auth_mode: "regular", rights_mode: "teams", external_access: true }),
    );
    await waitFor(() =>
      expect(clipboard.writeText).toHaveBeenCalledWith("https://cockpit.example.com/artifacts/report-pdf"),
    );
    expect(await screen.findByText("External link")).toBeTruthy();
    expect(screen.getAllByDisplayValue("https://cockpit.example.com/artifacts/report-pdf").length).toBe(1);
  });

  test("a public link never carries the flag", async () => {
    mount();
    await createButton();
    fireEvent.click(screen.getByRole("switch"));
    fireEvent.click(screen.getByRole("button", { name: "Public" }));
    fireEvent.click(await createButton());
    await waitFor(() => expect(mocks.create).toHaveBeenCalled());
    expect(mocks.create.mock.calls[0][0]).not.toHaveProperty("external_access");
  });

  test("an untouched switch sends no flag and copies the normal link", async () => {
    mount();
    fireEvent.click(await createButton());
    await waitFor(() => expect(mocks.create).toHaveBeenCalled());
    expect(mocks.create.mock.calls[0][0]).not.toHaveProperty("external_access");
    await waitFor(() =>
      expect(clipboard.writeText).toHaveBeenCalledWith(`${window.location.origin}/artifacts/report-pdf`),
    );
    expect(screen.queryByText("External link")).toBeNull();
  });

  test("a non-super-admin sees no switch", async () => {
    mount(false);
    await createButton();
    expect(screen.queryByRole("switch")).toBeNull();
  });

  test("released while the companion is no longer connected: the success view says so", async () => {
    mount();
    const create = await createButton();
    fireEvent.click(screen.getByRole("switch"));
    mocks.useCompanionStatus.mockReturnValue({
      status: { state: "unreachable", host: "cockpit.example.com", checkedAt: "x" },
      loading: false,
      error: null,
      check: () => {},
    });
    fireEvent.click(screen.getByText("pick team")); // re-renders with the new status
    fireEvent.click(create);
    await screen.findByText("Link created");
    expect(
      screen.getByText(
        "Released externally, but the companion server is not connected right now, so the external link is not available.",
      ),
    ).toBeTruthy();
    expect(screen.queryByText("External link")).toBeNull();
  });

  test("connected, or never released: no such line", async () => {
    mount();
    fireEvent.click(await createButton());
    await screen.findByText("Link created");
    expect(screen.queryByText(/not connected right now/)).toBeNull();
  });
});
