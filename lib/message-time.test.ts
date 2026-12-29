import { describe, expect, it } from "vitest";

import { messageTimeLabel, withStoredTime } from "./message-time";

const now = new Date("2026-03-10T15:00:00Z");

describe("messageTimeLabel", () => {
  it("shows hours and minutes for a message from today", () => {
    const label = messageTimeLabel("2026-03-10T09:05:00Z", "en-GB", now, "UTC");
    expect(label?.label).toBe("09:05");
    expect(label?.iso).toBe("2026-03-10T09:05:00.000Z");
  });

  it("shows date and time for a message from another day", () => {
    const label = messageTimeLabel("2026-03-09T23:30:00Z", "en-GB", now, "UTC");
    expect(label?.label).toContain("9 Mar 2026");
    expect(label?.label).toContain("23:30");
  });

  it("decides 'today' in the display time zone", () => {
    // 23:30 UTC on the 9th is 00:30 on the 10th in Zurich, which is "today" there.
    const label = messageTimeLabel("2026-03-09T23:30:00Z", "en-GB", now, "Europe/Zurich");
    expect(label?.label).toBe("00:30");
  });

  it("always carries the full date and time for hover and screen readers", () => {
    const label = messageTimeLabel("2026-03-10T09:05:07Z", "en-GB", now, "UTC");
    expect(label?.full).toContain("10 March 2026");
    expect(label?.full).toContain("09:05:07");
  });

  it("follows the locale", () => {
    expect(messageTimeLabel("2026-03-09T23:30:00Z", "de-CH", now, "UTC")?.label).toContain("09.03.2026");
  });

  it("returns null for a missing or unreadable value", () => {
    for (const value of [undefined, null, "", "not a date", {}, [], NaN, new Date("x")]) {
      expect(messageTimeLabel(value, "en-GB", now)).toBeNull();
    }
  });

  it("accepts a Date and a timestamp", () => {
    expect(messageTimeLabel(new Date("2026-03-10T09:05:00Z"), "en-GB", now, "UTC")?.label).toBe("09:05");
    expect(messageTimeLabel(Date.parse("2026-03-10T09:05:00Z"), "en-GB", now, "UTC")?.label).toBe("09:05");
  });
});

describe("withStoredTime", () => {
  const content = JSON.stringify({ id: "m1", role: "user", parts: [{ type: "text", text: "Hello" }] });

  it("carries the row's time in the message metadata", () => {
    expect(withStoredTime({ content, createdAt: "2026-03-10T09:05:00Z" })).toEqual({
      id: "m1",
      role: "user",
      parts: [{ type: "text", text: "Hello" }],
      metadata: { createdAt: "2026-03-10T09:05:00Z" },
    });
  });

  it("keeps the other metadata and a time the message already carries", () => {
    const withMeta = JSON.stringify({ id: "m2", role: "assistant", parts: [], metadata: { totalTokens: 12, createdAt: "2026-01-01T00:00:00Z" } });
    expect(withStoredTime<any>({ content: withMeta, createdAt: "2026-03-10T09:05:00Z" })?.metadata).toEqual({
      totalTokens: 12,
      createdAt: "2026-01-01T00:00:00Z",
    });
  });

  it("leaves the message as it is when the row has no time", () => {
    expect(withStoredTime({ content })).toEqual(JSON.parse(content));
    expect(withStoredTime({ content, createdAt: null })).toEqual(JSON.parse(content));
  });

  it("returns null for content that is not JSON", () => {
    expect(withStoredTime({ content: "{broken", createdAt: "2026-03-10T09:05:00Z" })).toBeNull();
  });
});
