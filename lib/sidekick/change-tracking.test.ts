import { beforeEach, describe, expect, test } from "vitest";

import { MAX_ANNOUNCED, resetChangeTracking, shouldEmitChange } from "./change-tracking";

beforeEach(resetChangeTracking);

describe("shouldEmitChange", () => {
  test("fires once for a call this page saw finish", () => {
    expect(shouldEmitChange("c1", "approval-requested", false)).toBe(false);
    expect(shouldEmitChange("c1", "output-available", true)).toBe(true);
    expect(shouldEmitChange("c1", "output-available", true)).toBe(false);
  });

  test("never fires for a call that was already finished when first seen (a reloaded session)", () => {
    expect(shouldEmitChange("old", "output-available", true)).toBe(false);
    expect(shouldEmitChange("old", "output-available", true)).toBe(false);
  });

  test("does not fire for an output that is not a change", () => {
    expect(shouldEmitChange("c2", "input-available", false)).toBe(false);
    expect(shouldEmitChange("c2", "output-available", false)).toBe(false);
  });

  test("an announced call never fires again, even if it is seen unfinished once more", () => {
    shouldEmitChange("c3", "input-available", false);
    expect(shouldEmitChange("c3", "output-available", true)).toBe(true);
    shouldEmitChange("c3", "input-available", false);
    expect(shouldEmitChange("c3", "output-available", true)).toBe(false);
  });

  test("the announced record stays bounded", () => {
    for (let i = 0; i <= MAX_ANNOUNCED + 10; i += 1) {
      shouldEmitChange(`b${i}`, "input-available", false);
      shouldEmitChange(`b${i}`, "output-available", true);
    }
    // The newest ids are still guarded.
    shouldEmitChange(`b${MAX_ANNOUNCED}`, "input-available", false);
    expect(shouldEmitChange(`b${MAX_ANNOUNCED}`, "output-available", true)).toBe(false);
  });

  test("a call without an id never fires", () => {
    expect(shouldEmitChange("", "input-available", false)).toBe(false);
    expect(shouldEmitChange("", "output-available", true)).toBe(false);
  });
});
