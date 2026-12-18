import { describe, expect, it } from "vitest";

import { buildPayload, inferenceFromRole, permissionsFromRole } from "./role-form-state";

describe("role form state: inference", () => {
  it.each([null, undefined, false])(
    "a role with inference %s loads as switch off",
    (inference) => {
      expect(inferenceFromRole({ id: "r", name: "n", inference })).toBe(false);
    },
  );

  it("a role with inference true loads as switch on", () => {
    expect(inferenceFromRole({ id: "r", name: "n", inference: true })).toBe(true);
  });

  it("create mode starts with the switch off", () => {
    expect(inferenceFromRole(null)).toBe(false);
  });

  it("saving always sends an explicit boolean", () => {
    const state = permissionsFromRole(null);
    expect(buildPayload("n", state, true).inference).toBe(true);
    expect(buildPayload("n", state, false).inference).toBe(false);
  });
});
