import { describe, expect, test } from "vitest";

import { safeDestination } from "./safe-destination";

describe("safeDestination", () => {
  test("keeps same-origin paths, including query and encoded input", () => {
    expect(safeDestination("/artifacts/x")).toBe("/artifacts/x");
    expect(safeDestination("/chat?a=1#b")).toBe("/chat?a=1#b");
    expect(safeDestination(encodeURIComponent("/artifacts/x?y=1"))).toBe("/artifacts/x?y=1");
  });

  test.each([
    ["absolute URL", "https://evil.example"],
    ["protocol-relative", "//evil.example"],
    ["backslash", "/\\evil.example"],
    ["encoded backslash", "/%5Cevil.example"],
    ["javascript scheme", "javascript:alert(1)"],
    ["encoded protocol-relative", "%2F%2Fevil.example"],
    ["double-encoded", "%252F%252Fevil.example"],
    ["control character", "/a\tb"],
    ["newline", "/\n/evil.example"],
    ["tab-prefixed slashes", "/\t/evil.example"],
    ["no leading slash", "artifacts/x"],
  ])("falls back to / for %s", (_l, raw) => {
    expect(safeDestination(raw)).toBe("/");
  });

  test.each([undefined, null, ""])("falls back to / for %s", (raw) => {
    expect(safeDestination(raw)).toBe("/");
  });
});
