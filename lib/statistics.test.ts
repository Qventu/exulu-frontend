import { describe, expect, it } from "vitest";
import { statValue } from "./statistics";

describe("statValue", () => {
  it("parses integer and decimal strings", () => {
    expect(statValue({ value: "7" })).toBe(7);
    expect(statValue({ value: "1234.5" })).toBe(1234.5);
  });

  it("returns 0 for missing rows, null, undefined and non-numeric values", () => {
    expect(statValue({ value: null })).toBe(0);
    expect(statValue({})).toBe(0);
    expect(statValue(undefined)).toBe(0);
    expect(statValue(null)).toBe(0);
    expect(statValue({ value: "abc" })).toBe(0);
  });

  it("totals string values numerically instead of concatenating", () => {
    expect([{ value: "3" }, { value: "4" }].reduce((sum, row) => sum + statValue(row), 0)).toBe(7);
  });
});
