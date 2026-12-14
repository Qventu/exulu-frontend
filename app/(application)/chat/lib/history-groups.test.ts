import { describe, expect, it } from "vitest";
import { historyGroups, RECENTS_LIMIT } from "./history-groups";

const chat = (id: string, title = id) => ({ id, title });

describe("conversation history", () => {
  it("keeps the pin order, including older chats outside the recent page, without duplicates", () => {
    const rows = Array.from({ length: 22 }, (_, i) => chat(String(i)));
    const pins = [chat("old"), chat("1"), chat("0")];
    expect(historyGroups(rows, pins, "")).toEqual([
      { key: "pinned", rows: pins },
      { key: "recents", rows: rows.slice(2, 2 + RECENTS_LIMIT) },
    ]);
  });
  it("filters both groups and hides empty sections", () => {
    const pins = [chat("1", "Dock Hall")];
    const rows = [chat("2", "Hall rental"), ...pins];
    expect(historyGroups(rows, pins, " hall ")).toHaveLength(2);
    expect(historyGroups(rows, pins, "DO")).toEqual([{ key: "pinned", rows: pins }]);
    expect(historyGroups(rows, pins, "Rent")).toEqual([{ key: "recents", rows: [rows[0]] }]);
    expect(historyGroups(rows, pins, "missing")).toEqual([]);
  });
  it("returns an unpinned chat to its original chronological position", () => {
    const rows = [chat("new"), chat("middle"), chat("old")];
    expect(historyGroups(rows, [], "")).toEqual([{ key: "recents", rows }]);
    expect(historyGroups([], [chat("only")], "")).toEqual([{ key: "pinned", rows: [chat("only")] }]);
  });
});
