import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import {
  computeExpiryState,
  fetchTokenIssuedAtOrAfter,
  tokenIssuedAt,
} from "./hooks";

/** Unsigned three-part token: the page only decodes, it never verifies. */
function jwt(claims: Record<string, unknown>): string {
  const payload = Buffer.from(JSON.stringify(claims)).toString("base64url");
  return `header.${payload}.signature`;
}

describe("tokenIssuedAt", () => {
  it("reads iat in seconds", () => {
    expect(tokenIssuedAt(jwt({ iat: 1234 }))).toBe(1234);
  });
  it("returns null for garbage or a missing iat", () => {
    expect(tokenIssuedAt("nope")).toBeNull();
    expect(tokenIssuedAt(jwt({ exp: 5 }))).toBeNull();
  });
});

describe("fetchTokenIssuedAtOrAfter", () => {
  it("returns the first token whose iat is at or after the cutoff", async () => {
    const tokens = [jwt({ iat: 99 }), jwt({ iat: 99 }), jwt({ iat: 100 })];
    const got = await fetchTokenIssuedAtOrAfter(100, async () => tokens.shift()!, {
      delayMs: 0,
    });
    expect(tokenIssuedAt(got)).toBe(100);
    expect(tokens).toHaveLength(0);
  });

  it("gives up with an error after the configured attempts", async () => {
    let calls = 0;
    await expect(
      fetchTokenIssuedAtOrAfter(
        100,
        async () => {
          calls += 1;
          return jwt({ iat: 1 });
        },
        { attempts: 3, delayMs: 0 },
      ),
    ).rejects.toThrow();
    expect(calls).toBe(3);
  });

  it("treats a missing token as a failed attempt", async () => {
    const tokens: (string | null)[] = [null, jwt({ iat: 100 })];
    const got = await fetchTokenIssuedAtOrAfter(100, async () => tokens.shift(), {
      delayMs: 0,
    });
    expect(tokenIssuedAt(got)).toBe(100);
  });
});

describe("computeExpiryState", () => {
  const now = Date.UTC(2026, 11, 18);
  const at = (ms: number) => new Date(now + ms);
  const HOUR = 3_600_000;

  it("is in days from 48 hours up", () => {
    expect(computeExpiryState(at(89 * 24 * HOUR), now)).toEqual({ kind: "days", days: 89 });
    expect(computeExpiryState(at(48 * HOUR), now)).toEqual({ kind: "days", days: 2 });
  });
  it("stays in hours under 48 hours", () => {
    expect(computeExpiryState(at(47 * HOUR), now)).toEqual({ kind: "ok", hours: 47 });
  });
  it("keeps the soon, expired and no-expiry states", () => {
    expect(computeExpiryState(at(30 * 60_000), now)).toEqual({ kind: "soon", minutes: 30 });
    expect(computeExpiryState(at(-1), now)).toEqual({ kind: "expired" });
    expect(computeExpiryState(null, now)).toEqual({ kind: "noExpiry" });
  });
});

describe("generateJWT", () => {
  it("signs with the configurable lifetime, not a fixed 365 days", () => {
    const src = readFileSync(
      path.join(process.cwd(), "app/api/auth/[...nextauth]/options.ts"),
      "utf8",
    );
    expect(src).not.toContain("'365d'");
    expect(src).not.toContain('"365d"');
    expect(src).toContain("personalTokenMaxAgeDays()");
  });
});
