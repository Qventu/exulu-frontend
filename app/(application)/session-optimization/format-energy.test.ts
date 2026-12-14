import { describe, expect, it } from "vitest";

import { formatEnergyRange } from "./format-energy";

const text = (lo: number, hi: number, loc = "en") => formatEnergyRange(lo, hi, loc)?.text;

describe("formatEnergyRange", () => {
  it("uses kWh from 1000 Wh upward", () => {
    expect(text(700, 10000)).toBe("0.7–10 kWh");
  });
  it("uses Wh below that, no decimals from 100 up", () => {
    expect(text(120.4, 850.6)).toBe("120–851 Wh");
    expect(text(120, 850)).toBe("120–850 Wh");
  });
  it("uses the locale's number format", () => {
    expect(text(700, 10000, "de")).toBe("0,7–10 kWh");
  });
  it("keeps at most two decimals below 10", () => {
    expect(text(0, 0.4)).toBe("0–0.4 Wh");
    expect(text(1234, 5678)).toBe("1.23–5.68 kWh");
  });
  it("returns the less-than form for tiny values", () => {
    expect(formatEnergyRange(0.001, 0.002, "en")).toEqual({ text: "< 0.1 Wh", lessThan: true });
    expect(formatEnergyRange(0, 0.04, "de")).toEqual({ text: "< 0,1 Wh", lessThan: true });
  });
  it("reports lessThan false for a normal range", () => {
    expect(formatEnergyRange(700, 10000, "en")?.lessThan).toBe(false);
  });
  it("adds decimals until the two numbers differ", () => {
    expect(text(995, 1004)).toBe("0.995–1.004 kWh");
  });
  it("falls back to the less-than form of the high value when they stay identical", () => {
    expect(formatEnergyRange(5, 5, "en")).toEqual({ text: "< 5 Wh", lessThan: true });
    expect(formatEnergyRange(1000.0001, 1000.0002, "en")).toEqual({
      text: "< 1 kWh",
      lessThan: true,
    });
  });
  it("chooses the unit after rounding", () => {
    expect(text(900, 999.6)).toBe("0.9–1 kWh");
  });
  it("swaps low and high when low is above high", () => {
    expect(text(850, 120)).toBe("120–850 Wh");
  });
  it("never prints NaN for bad input", () => {
    expect(formatEnergyRange(Number.NaN, -3, "en")).toBeNull();
    expect(formatEnergyRange(1, Number.POSITIVE_INFINITY, "en")).toBeNull();
    expect(formatEnergyRange(0, 0, "en")).toBeNull();
  });
});
