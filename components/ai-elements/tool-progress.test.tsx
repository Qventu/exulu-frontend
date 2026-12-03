// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

import { readToolProgress } from "@/components/tool-progress";
import { ToolProgressBar } from "./tool-progress";

afterEach(cleanup);

const part = (output: unknown, overrides: Record<string, unknown> = {}) => ({
  type: "tool-ingest_document", state: "output-available", preliminary: true, output, ...overrides,
});

describe("readToolProgress", () => {
  it("reads a preliminary progress output, also as JSON text", () => {
    expect(readToolProgress(part({ status: "progress", label: " Lines ", done: 40, total: 217 }))).toEqual({ label: "Lines", done: 40, total: 217 });
    expect(readToolProgress(part(JSON.stringify({ status: "progress", done: 9, total: 4 })))).toEqual({ label: null, done: 4, total: 4 });
    expect(readToolProgress(part({ status: "progress" }))).toEqual({ label: null, done: null, total: null });
    expect(readToolProgress(part({ status: "progress", done: 3 }))).toEqual({ label: null, done: null, total: null });
  });

  it("is null for a final output, another shape or a real result that merely has the status", () => {
    expect(readToolProgress(part({ status: "progress", done: 1, total: 2 }, { preliminary: false }))).toBeNull();
    expect(readToolProgress(part({ status: "progress", result: "done" }))).toBeNull();
    expect(readToolProgress(part({ status: "reading", filename: "a.pdf" }))).toBeNull();
    expect(readToolProgress(part("plain text"))).toBeNull();
    expect(readToolProgress(part(undefined, { state: "input-available" }))).toBeNull();
    expect(readToolProgress(null)).toBeNull();
  });
});

describe("ToolProgressBar", () => {
  it("shows a determinate bar with the label and the counts", () => {
    render(<ToolProgressBar progress={{ label: "Lines", done: 1, total: 4 }} title="Ingest document" />);
    const bar = screen.getByRole("progressbar");
    expect(bar.getAttribute("aria-valuenow")).toBe("25");
    expect(bar.getAttribute("aria-label")).toBe("Lines");
    expect(screen.getByText("Lines")).toBeDefined();
    expect(screen.getByText("1 / 4")).toBeDefined();
  });

  it("shows an indeterminate bar named after the tool when there are no counts and no label", () => {
    render(<ToolProgressBar progress={{ label: null, done: null, total: null }} title="Ingest document" />);
    const bar = screen.getByRole("progressbar");
    expect(bar.getAttribute("aria-valuenow")).toBeNull();
    expect(bar.getAttribute("aria-label")).toBe("Ingest document");
  });
});
