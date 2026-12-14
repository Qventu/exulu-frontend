import { describe, expect, it } from "vitest";

import { formatEnergyRange } from "./format-energy";

describe("formatEnergyRange", () => {
  it("uses kWh from 1000 Wh upward", () => {
    expect(formatEnergyRange(700, 10000, "en")).toBe("0.7–10 kWh");
  });
  it("uses Wh below that, no decimals from 100 up", () => {
    expect(formatEnergyRange(120.4, 850.6, "en")).toBe("120–851 Wh");
    expect(formatEnergyRange(120, 850, "en")).toBe("120–850 Wh");
  });
  it("uses the locale's number format", () => {
    expect(formatEnergyRange(700, 10000, "de")).toBe("0,7–10 kWh");
  });
  it("keeps at most two decimals below 10", () => {
    expect(formatEnergyRange(0, 0.4, "en")).toBe("0–0.4 Wh");
    expect(formatEnergyRange(1234, 5678, "en")).toBe("1.23–5.68 kWh");
  });
  it("never prints NaN for bad input", () => {
    expect(formatEnergyRange(Number.NaN, -3, "en")).toBe("0–0 Wh");
  });
});
