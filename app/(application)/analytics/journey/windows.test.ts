import { describe, expect, it } from "vitest";
import { lensFromSearchParams, resolveWindow, wasRangeReset } from "../lens";
import { DAY } from "./adoption";

describe("daily usage windows", () => {
  it.each([
    ["24h", 1],
    ["7d", 7],
    ["14d", 14],
    ["30d", 30],
  ] as const)("uses %s without overlapping calendar dates", (range, n) => {
    const { current, previous } = resolveWindow(
      lensFromSearchParams(new URLSearchParams({ range })),
      new Date("2026-03-30T21:40:00Z"),
    );
    expect(Date.parse(current.to) - Date.parse(current.from)).toBe(
      (n - 1) * DAY,
    );
    expect(Date.parse(previous.to)).toBe(Date.parse(current.from) - DAY);
    expect(current.durationMs).toBe(n * DAY);
    expect(previous.durationMs).toBe(n * DAY);
  });
  it("counts both boundaries in a custom range", () => {
    const query = new URLSearchParams(
      "range=custom&from=2026-10-01&to=2026-10-31",
    );
    expect(wasRangeReset(query)).toBe(true);
    query.set("to", "2026-10-30");
    const { current, previous } = resolveWindow(lensFromSearchParams(query));
    expect(current.durationMs).toBe(30 * DAY);
    expect(previous.to.slice(0, 10)).toBe("2026-09-30");
  });
});
