// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import enMessages from "@/messages/en.json";

import { testItem } from "../test-item";

/**
 * "Versions…": the current file and the older ones the backend kept (five
 * files at most), each downloadable and restorable — restore only after a
 * second, explicit click.
 */

const api = vi.hoisted(() => ({ getSettings: vi.fn(), restoreVersion: vi.fn(), downloadVersion: vi.fn() }));
const toasts = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("@/lib/api/shared-artifacts", () => ({ sharedArtifactsApi: api }));
vi.mock("sonner", () => ({ toast: toasts }));

import { VersionsDialog } from "./versions-dialog";

const t = enMessages.artifacts;
const ITEM = testItem("export-template", "matrix-v3.xlsx", { title: "Excel export", kind: "template", versionCount: 2 });

const SETTINGS = {
  name: "export-template",
  auth_mode: "regular",
  expires_at: null,
  rights_mode: "private",
  content_type: null,
  s3key: "user_1/c-_EXULU_matrix-v3.xlsx",
  created_by: 1,
  rbac: { users: [], roles: [], teams: [] },
  agent_slots: [],
  versions: [
    { s3key: "user_1/b-_EXULU_matrix-v2.xlsx", filename: "matrix-v2.xlsx", content_type: null, replaced_at: "2026-11-20T10:00:00.000Z", replaced_by: { id: 2, name: "Ben Builder" } },
    { s3key: "user_1/a-_EXULU_matrix-v1.xlsx", filename: "matrix-v1.xlsx", content_type: null, replaced_at: "2026-11-01T10:00:00.000Z", replaced_by: null },
  ],
};

function renderDialog(item: typeof ITEM | null = ITEM) {
  const onOpenChange = vi.fn();
  const onRestored = vi.fn();
  render(
    <NextIntlClientProvider locale="en" messages={enMessages}>
      <VersionsDialog item={item} onOpenChange={onOpenChange} onRestored={onRestored} />
    </NextIntlClientProvider>,
  );
  return { onOpenChange, onRestored };
}

const rowOf = (filename: string) => screen.getByText(filename).closest("li") as HTMLElement;

describe("VersionsDialog", () => {
  beforeEach(() => {
    api.getSettings.mockReset().mockResolvedValue(SETTINGS);
    api.restoreVersion.mockReset().mockResolvedValue({ name: "export-template" });
    api.downloadVersion.mockReset().mockResolvedValue(new Blob(["x"]));
    toasts.success.mockReset();
    toasts.error.mockReset();
  });
  afterEach(cleanup);

  it("lists the current file first, then the older versions with when and by whom they were replaced", async () => {
    renderDialog();
    await screen.findByText("matrix-v3.xlsx");
    expect(api.getSettings).toHaveBeenCalledWith("export-template");
    const files = screen.getAllByRole("listitem").map((li) => li.querySelector("p")?.textContent);
    expect(files).toEqual(["matrix-v3.xlsx", "matrix-v2.xlsx", "matrix-v1.xlsx"]);
    expect(within(rowOf("matrix-v3.xlsx")).getByText(t.versionCurrent)).toBeDefined();
    // The current file has neither Restore nor Download here.
    expect(within(rowOf("matrix-v3.xlsx")).queryByRole("button")).toBeNull();
    expect(within(rowOf("matrix-v2.xlsx")).getByText(/Ben Builder/)).toBeDefined();
    expect(within(rowOf("matrix-v1.xlsx")).getByText(/^Replaced /)).toBeDefined();
  });

  it("says that at most five files are kept: the current one plus four older", async () => {
    renderDialog();
    await screen.findByText("matrix-v3.xlsx");
    expect(screen.getByText(t.versionsDescription.replace("{max}", "5").replace("{older}", "4"))).toBeDefined();
  });

  it("restores only after the confirmation, with the version's s3key, and reloads the list", async () => {
    const { onRestored } = renderDialog();
    await screen.findByText("matrix-v2.xlsx");
    fireEvent.click(within(rowOf("matrix-v2.xlsx")).getByRole("button", { name: `${t.versionRestore}: matrix-v2.xlsx` }));
    // First click: a confirmation, not a call.
    expect(api.restoreVersion).not.toHaveBeenCalled();
    expect(screen.getByText(t.versionRestoreHint)).toBeDefined();

    fireEvent.click(within(rowOf("matrix-v2.xlsx")).getByRole("button", { name: t.versionRestoreConfirm }));
    await waitFor(() => expect(onRestored).toHaveBeenCalledWith("export-template"));
    expect(api.restoreVersion).toHaveBeenCalledTimes(1);
    expect(api.restoreVersion).toHaveBeenCalledWith("export-template", "user_1/b-_EXULU_matrix-v2.xlsx");
    expect(toasts.success).toHaveBeenCalledTimes(1);
    // What was current is a version now — the dialog asked again.
    await waitFor(() => expect(api.getSettings).toHaveBeenCalledTimes(2));
  });

  it("can be cancelled at the confirmation without restoring anything", async () => {
    renderDialog();
    await screen.findByText("matrix-v1.xlsx");
    fireEvent.click(within(rowOf("matrix-v1.xlsx")).getByRole("button", { name: `${t.versionRestore}: matrix-v1.xlsx` }));
    fireEvent.click(within(rowOf("matrix-v1.xlsx")).getByRole("button", { name: t.cancel }));
    expect(api.restoreVersion).not.toHaveBeenCalled();
    expect(within(rowOf("matrix-v1.xlsx")).getByRole("button", { name: `${t.versionRestore}: matrix-v1.xlsx` })).toBeDefined();
  });

  it("keeps the dialog usable and reports it when the restore is refused", async () => {
    api.restoreVersion.mockRejectedValue(new Error("Only the creator can do that"));
    const { onRestored } = renderDialog();
    await screen.findByText("matrix-v2.xlsx");
    fireEvent.click(within(rowOf("matrix-v2.xlsx")).getByRole("button", { name: `${t.versionRestore}: matrix-v2.xlsx` }));
    fireEvent.click(within(rowOf("matrix-v2.xlsx")).getByRole("button", { name: t.versionRestoreConfirm }));
    await waitFor(() => expect(toasts.error).toHaveBeenCalledWith(t.versionRestoreFailed, { description: "Only the creator can do that" }));
    expect(onRestored).not.toHaveBeenCalled();
    expect(api.getSettings).toHaveBeenCalledTimes(1);
  });

  it("downloads an older version through the authenticated route", async () => {
    const createObjectURL = vi.fn(() => "blob:x");
    const revokeObjectURL = vi.fn();
    Object.assign(URL, { createObjectURL, revokeObjectURL });
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    renderDialog();
    await screen.findByText("matrix-v1.xlsx");
    fireEvent.click(within(rowOf("matrix-v1.xlsx")).getByRole("button", { name: `${t.download}: matrix-v1.xlsx` }));
    await waitFor(() => expect(click).toHaveBeenCalledTimes(1));
    expect(api.downloadVersion).toHaveBeenCalledWith("export-template", "user_1/a-_EXULU_matrix-v1.xlsx");
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:x");
    click.mockRestore();
  });

  it("shows the empty note for an artifact that was never replaced, and an error when the list cannot be read", async () => {
    api.getSettings.mockResolvedValueOnce({ ...SETTINGS, versions: undefined });
    renderDialog();
    await screen.findByText(t.versionsEmpty);
    cleanup();
    api.getSettings.mockRejectedValueOnce(new Error("403"));
    renderDialog();
    await screen.findByText(t.versionsLoadFailed);
  });

  it("loads nothing while closed", () => {
    renderDialog(null);
    expect(api.getSettings).not.toHaveBeenCalled();
  });
});
