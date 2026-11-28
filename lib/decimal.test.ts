import { describe, expect, it } from "vitest";

import { canonicalizeDecimalInput, formatDecimal, isValidDecimalInput } from "./decimal";

describe("formatDecimal", () => {
  it("groups thousands and keeps every decimal", () => {
    expect(formatDecimal("1234567.5", "en")).toBe("1,234,567.5");
    expect(formatDecimal("1234567.5", "de")).toBe("1.234.567,5");
    expect(formatDecimal("-0.1234", "en")).toBe("-0.1234");
    expect(formatDecimal("1234567890123456.1234", "en")).toBe(
      "1,234,567,890,123,456.1234",
    );
  });
  it("returns an empty string for null/undefined", () => {
    expect(formatDecimal(null, "en")).toBe("");
    expect(formatDecimal(undefined, "en")).toBe("");
  });
  it("keeps the sign of values between -1 and 0", () => {
    expect(formatDecimal("-0.5", "en")).toBe("-0.5");
  });
});

describe("isValidDecimalInput", () => {
  it("accepts canonical and in-progress input", () => {
    expect(
      ["", "-", "12.", "12.5", "-0.1234"].every(isValidDecimalInput),
    ).toBe(true);
  });
  it("rejects everything else", () => {
    expect(
      ["1,5", "1.23456", "abc", "1e3", "12345678901234567"].some(
        isValidDecimalInput,
      ),
    ).toBe(false);
  });
});

describe("formatDecimal robustness", () => {
  it("returns a non-canonical string raw instead of throwing", () => {
    expect(formatDecimal("-", "en")).toBe("-");
    expect(formatDecimal("abc", "en")).toBe("abc");
  });
});

describe("canonicalizeDecimalInput", () => {
  it.each([
    ["", null],
    ["-", null],
    [".", null],
    ["-.", null],
    ["12.", "12"],
    [".5", "0.5"],
    ["007", "7"],
    ["-0", "0"],
    ["-0.0", "0"],
    ["1.50", "1.5"],
    ["-4500", "-4500"],
    ["-0.1234", "-0.1234"],
    ["1234567890123456.1234", "1234567890123456.1234"],
  ])("%j -> %j", (raw, expected) => {
    expect(canonicalizeDecimalInput(raw)).toBe(expected);
  });
});
