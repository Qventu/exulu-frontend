import { describe, expect, it } from "vitest";

import { displayedFingerprints, duplicatePaths, normalizeSkillPath, revealHidden } from "./review-display";

describe("revealHidden", () => {
  it("shows a bidi override as a visible badge", () => {
    expect(revealHidden("evil‮gnp.exe")).toBe("evil‹U+202E›gnp.exe");
  });
  it("shows a zero-width space, a BOM and a word joiner", () => {
    expect(revealHidden("a​b﻿c⁠d")).toBe("a‹U+200B›b‹U+FEFF›c‹U+2060›d");
  });
  it("shows C0 and C1 controls but keeps tab and newline", () => {
    expect(revealHidden("a\tb\nc\u0007d\u0085e")).toBe("a\tb\nc‹U+0007›d‹U+0085›e");
  });
  it("keeps a CRLF line ending and shows a lone carriage return", () => {
    expect(revealHidden("a\r\nb\rc")).toBe("a\nb‹U+000D›c");
  });
  it("leaves ordinary text, umlauts and emoji alone", () => {
    expect(revealHidden("Grüße 👋 api.example.com/v1")).toBe("Grüße 👋 api.example.com/v1");
  });
});

describe("normalizeSkillPath and duplicatePaths", () => {
  it("trims a leading ./ and /", () => {
    expect(normalizeSkillPath("./actions.yaml")).toBe("actions.yaml");
    expect(normalizeSkillPath("/actions.yaml")).toBe("actions.yaml");
    expect(normalizeSkillPath("scripts/a.py")).toBe("scripts/a.py");
  });
  it("finds the same path written two ways", () => {
    expect(duplicatePaths(["actions.yaml", "SKILL.md", "./actions.yaml"])).toEqual(["actions.yaml"]);
    expect(duplicatePaths(["a", "b"])).toEqual([]);
  });
});

describe("displayedFingerprints", () => {
  it("lists the fingerprint of each displayed action and skips actions without one", () => {
    const review = { actions: [{ action: "a", fingerprint: "f1" }, { action: "b" }, { action: "c", fingerprint: "f3" }] };
    expect(displayedFingerprints(review as never)).toEqual([
      { action: "a", fingerprint: "f1" },
      { action: "c", fingerprint: "f3" },
    ]);
  });
});
