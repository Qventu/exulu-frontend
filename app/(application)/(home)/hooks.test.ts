import { describe, expect, it } from "vitest";
import { totalOf } from "./hooks";

describe("totalOf", () => {
  it("sums string statistics values numerically", () => {
    expect(totalOf([{ group: "a", value: "3" }, { group: "b", value: "4" }])).toBe(7);
  });

  it("treats null values and missing rows as 0", () => {
    expect(totalOf([{ group: "a", value: null }, { group: "b", value: "2" }])).toBe(2);
    expect(totalOf(undefined)).toBe(0);
  });
});
