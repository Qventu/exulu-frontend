// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import enMessages from "@/messages/en.json";

import { testItem } from "../test-item";

/**
 * "Edit details": title, description, tags, collection, the template switch
 * and the address. Only what changed is sent; changing the address keeps the
 * old rename behaviour (warning, favourites follow).
 */

const api = vi.hoisted(() => ({ update: vi.fn() }));
const toasts = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("@/lib/api/shared-artifacts", () => ({ sharedArtifactsApi: api }));
vi.mock("sonner", () => ({ toast: toasts }));

import { DetailsDialog, detailsFormOf, detailsPatch } from "./details-dialog";

const t = enMessages.artifacts;
const ITEM = testItem("export-template", "matrix.xlsx", { title: "Excel export", description: "Old text", tags: ["pitch"], collection: "Vorlagen" });

describe("detailsPatch", () => {
  const form = detailsFormOf(ITEM);

  it("is empty when nothing changed", () => {
    expect(detailsPatch(ITEM, form)).toEqual({});
    expect(detailsPatch(ITEM, { ...form, title: "  Excel export  " })).toEqual({});
  });

  it("sends only the changed fields, and null for an emptied one", () => {
    expect(detailsPatch(ITEM, { ...form, title: "Export sheet", description: "" })).toEqual({ title: "Export sheet", description: null });
    expect(detailsPatch(ITEM, { ...form, collection: "  " })).toEqual({ collection: null });
    expect(detailsPatch(ITEM, { ...form, tags: ["pitch", "excel"] })).toEqual({ tags: ["pitch", "excel"] });
  });

  it("sets and clears the template kind", () => {
    expect(detailsPatch(ITEM, { ...form, template: true })).toEqual({ kind: "template" });
    const template = testItem("t", "t.xlsx", { kind: "template" });
    expect(detailsPatch(template, { ...detailsFormOf(template), template: false })).toEqual({ kind: null });
  });

  it("slugifies a changed address", () => {
    expect(detailsPatch(ITEM, { ...form, name: "Export Template 2026" })).toEqual({ name: "export-template-2026" });
    expect(detailsPatch(ITEM, { ...form, name: "Export Template" })).toEqual({});
  });

  it("drops every library field on a backend without the artifact library", () => {
    expect(detailsPatch(ITEM, { ...form, title: "New", tags: [], template: true, name: "renamed" }, true)).toEqual({ name: "renamed" });
  });
});

function renderDialog(props: Partial<React.ComponentProps<typeof DetailsDialog>> = {}) {
  const onOpenChange = vi.fn();
  const onSaved = vi.fn();
  render(
    <NextIntlClientProvider locale="en" messages={enMessages}>
      <DetailsDialog item={ITEM} onOpenChange={onOpenChange} onSaved={onSaved} collections={["Pitch", "Vorlagen"]} tags={["pitch", "excel"]} {...props} />
    </NextIntlClientProvider>,
  );
  return { onOpenChange, onSaved };
}

describe("DetailsDialog", () => {
  beforeEach(() => {
    // Radix Switch measures itself; jsdom has no ResizeObserver.
    vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
    api.update.mockReset().mockImplementation(async (name: string, input: { name?: string }) => ({ name: input.name ?? name }));
    toasts.success.mockReset();
    toasts.error.mockReset();
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("prefills from the row and keeps Save disabled until something changes", () => {
    renderDialog();
    expect((screen.getByLabelText(t.fieldTitle) as HTMLInputElement).value).toBe("Excel export");
    expect((screen.getByLabelText(t.fieldDescription) as HTMLTextAreaElement).value).toBe("Old text");
    expect((screen.getByLabelText(t.renameLabel) as HTMLInputElement).value).toBe("export-template");
    expect(screen.getByRole("switch", { name: t.fieldTemplate }).getAttribute("aria-checked")).toBe("false");
    expect((screen.getByRole("button", { name: t.detailsSave }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("saves the changed fields and reports no rename", async () => {
    const { onSaved, onOpenChange } = renderDialog();
    fireEvent.change(screen.getByLabelText(t.fieldTitle), { target: { value: "Export sheet" } });
    fireEvent.click(screen.getByRole("switch", { name: t.fieldTemplate }));
    fireEvent.click(screen.getByRole("button", { name: "Pitch" })); // an existing collection
    fireEvent.click(screen.getByRole("button", { name: t.detailsSave }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith("export-template", null));
    expect(api.update).toHaveBeenCalledWith("export-template", { title: "Export sheet", collection: "Pitch", kind: "template" });
    expect(toasts.success).toHaveBeenCalledWith(t.detailsSaved);
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("warns as soon as the address differs, and hands old and new name up so favourites follow", async () => {
    const { onSaved } = renderDialog();
    expect(screen.queryByRole("note")).toBeNull();
    fireEvent.change(screen.getByLabelText(t.renameLabel), { target: { value: "Pitch Export" } });
    expect(screen.getByRole("note").textContent).toContain("/artifacts/pitch-export");
    expect(screen.getByRole("note").textContent).toContain("stop working");
    fireEvent.click(screen.getByRole("button", { name: t.detailsSave }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith("export-template", "pitch-export"));
    expect(api.update).toHaveBeenCalledWith("export-template", { name: "pitch-export" });
  });

  it("stays open with the backend's message when saving fails", async () => {
    api.update.mockRejectedValue(new Error("A tag is longer than 40 characters"));
    const { onSaved, onOpenChange } = renderDialog();
    fireEvent.change(screen.getByLabelText(t.fieldTitle), { target: { value: "X" } });
    fireEvent.click(screen.getByRole("button", { name: t.detailsSave }));
    await waitFor(() => expect(toasts.error).toHaveBeenCalledWith(t.detailsFailed, { description: "A tag is longer than 40 characters" }));
    expect(onSaved).not.toHaveBeenCalled();
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
  });

  it("offers only the address on a backend without the artifact library", () => {
    renderDialog({ legacy: true });
    expect(screen.queryByLabelText(t.fieldTitle)).toBeNull();
    expect(screen.queryByRole("switch")).toBeNull();
    expect(screen.getByLabelText(t.renameLabel)).toBeDefined();
  });
});
