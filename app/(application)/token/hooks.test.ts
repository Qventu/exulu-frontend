import { describe, expect, it, vi } from "vitest";

import {
  computeExpiryState,
  fetchTokenIssuedAtOrAfter,
  renewPersonalToken,
  tokenFromSession,
  tokenIssuedAt,
} from "./hooks";

/** Unsigned three-part token: the page only decodes, it never verifies. */
function jwt(claims: Record<string, unknown>): string {
  const payload = Buffer.from(JSON.stringify(claims)).toString("base64url");
  return `header.${payload}.signature`;
}

describe("tokenFromSession", () => {
  it("reads the jwt a session carries", () => {
    expect(tokenFromSession({ user: { jwt: "a.b.c" } })).toBe("a.b.c");
  });
  it("returns null for no session or no jwt", () => {
    expect(tokenFromSession(null)).toBeNull();
    expect(tokenFromSession(undefined)).toBeNull();
    expect(tokenFromSession({ user: {} })).toBeNull();
    expect(tokenFromSession({ user: { jwt: "" } })).toBeNull();
  });
});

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

describe("renewPersonalToken", () => {
  function setup(over: Partial<Parameters<typeof renewPersonalToken>[0]> = {}) {
    const state = { token: "old" as string | null, notes: [] as string[] };
    const deps = {
      post: async () => ({ valid_after: 100 }),
      fetchToken: async () => jwt({ iat: 100 }),
      setToken: (t: string | null) => {
        state.token = t;
      },
      notify: (k: string) => {
        state.notes.push(k);
      },
      delayMs: 0,
      ...over,
    } as Parameters<typeof renewPersonalToken>[0];
    return { state, deps };
  }

  it("happy path ends with a token issued at or after valid_after", async () => {
    const tokens = [jwt({ iat: 99 }), jwt({ iat: 100 })];
    const { state, deps } = setup({ fetchToken: async () => tokens.shift() });
    await renewPersonalToken(deps);
    expect(tokenIssuedAt(state.token!)).toBeGreaterThanOrEqual(100);
    expect(state.notes).toEqual(["renewed"]);
  });

  it("keeps the old token and says renewFailed when the POST fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { state, deps } = setup({
      post: async () => {
        throw new Error("boom");
      },
    });
    await expect(renewPersonalToken(deps)).rejects.toThrow("boom");
    expect(state.token).toBe("old");
    expect(state.notes).toEqual(["renewFailed"]);
  });

  it("clears the token and says renewedNoToken when the POST succeeds but the fetch fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { state, deps } = setup({ fetchToken: async () => jwt({ iat: 1 }) });
    await expect(renewPersonalToken(deps)).rejects.toThrow();
    expect(state.token).toBeNull();
    expect(state.notes).toEqual(["renewedNoToken"]);
  });
});
