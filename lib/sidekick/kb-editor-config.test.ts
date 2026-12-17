import { describe, expect, test } from "vitest";

import { readStoredKbEditor } from "./kb-editor-config";

const tools = (config: Array<Record<string, unknown>>) => JSON.stringify([{ id: "knowledge_base_editor", config }]);

describe("readStoredKbEditor", () => {
  test("reads the grants and skip_approval from variable, dropping both-false grants", () => {
    const stored = readStoredKbEditor(
      tools([
        { name: "knowledge_bases", variable: JSON.stringify({ a: { create: true, update: false }, b: { create: false, update: false } }) },
        { name: "skip_approval", variable: "true" },
      ]),
    );
    expect(stored).toEqual({ present: true, grants: { a: { create: true, update: false } }, skipApproval: true });
  });

  test("variable wins over a stale value, as the backend merges from variable", () => {
    const stored = readStoredKbEditor(
      tools([
        { name: "knowledge_bases", variable: JSON.stringify({ a: { create: false, update: true } }), value: JSON.stringify({ b: { create: true, update: true } }) },
        { name: "skip_approval", variable: "false", value: "true" },
      ]),
    );
    expect(stored.grants).toEqual({ a: { create: false, update: true } });
    expect(stored.skipApproval).toBe(false);
  });

  test("value, then default, only when variable is empty or missing", () => {
    expect(readStoredKbEditor(tools([{ name: "knowledge_bases", variable: "", value: JSON.stringify({ b: { create: true, update: true } }) }])).grants).toEqual({
      b: { create: true, update: true },
    });
    expect(readStoredKbEditor(tools([{ name: "skip_approval", default: "true" }])).skipApproval).toBe(true);
  });

  test("no entry, or malformed tools, means no editor", () => {
    expect(readStoredKbEditor([{ id: "web" }])).toEqual({ present: false, grants: {}, skipApproval: false });
    expect(readStoredKbEditor("not json")).toEqual({ present: false, grants: {}, skipApproval: false });
  });
});
