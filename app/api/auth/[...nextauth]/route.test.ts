import { beforeEach, describe, expect, test, vi } from "vitest";

const nextAuth = vi.hoisted(() => vi.fn(async () => new Response("handled", { status: 200 })));
const otpRateLimited = vi.hoisted(() => vi.fn(async () => false));
const release = vi.hoisted(() => vi.fn());

vi.mock("next-auth", () => ({ default: nextAuth }));
vi.mock("./options", () => ({
  getAuthOptions: async () => ({}),
  pool: { connect: async () => ({ release }) },
}));
vi.mock("@/app/api/auth/[...nextauth]/options", () => ({
  getAuthOptions: async () => ({}),
  pool: { connect: async () => ({ release }) },
}));
vi.mock("@/lib/public-auth/otp-rate-limit", () => ({
  otpRateLimited,
  IP_LIMITS: () => [],
  EMAIL_LIMITS: () => [],
}));

import { GET, POST } from "./route";
import { NextRequest } from "next/server";

const req = (method: string, url: string, host: string, body?: string) =>
  new NextRequest(url, {
    method,
    headers: { host, ...(body ? { "content-type": "application/x-www-form-urlencoded" } : {}) },
    body,
  });

beforeEach(() => {
  nextAuth.mockClear();
  otpRateLimited.mockClear();
  vi.stubEnv("EXULU_COMPANION_HOST", "cockpit.example.com");
  vi.stubEnv("EXULU_INTERNAL_HOST", "imp.intern");
  vi.stubEnv("EXULU_PUBLIC_HOST", "");
  vi.stubEnv("AUTH_TRUST_HOST", "true");
});

describe("companion host", () => {
  test("e-mail sign-in is 404 and never reaches NextAuth", async () => {
    const res = await POST(req("POST", "https://cockpit.example.com/api/auth/signin/email", "cockpit.example.com", "email=a%40b.de"), {});
    expect(res.status).toBe(404);
    expect(await res.text()).toBe("Not found");
    expect(nextAuth).not.toHaveBeenCalled();
    expect(otpRateLimited).not.toHaveBeenCalled();
  });
  test("Google sign-in is 404", async () => {
    const res = await GET(req("GET", "https://cockpit.example.com/api/auth/signin/google", "cockpit.example.com"), {});
    expect(res.status).toBe(404);
    expect(nextAuth).not.toHaveBeenCalled();
  });
  test("forwarded host alone also closes it", async () => {
    const r = new NextRequest("https://imp.intern/api/auth/signin/google", {
      headers: { host: "imp.intern", "x-forwarded-host": "cockpit.example.com" },
    });
    expect((await GET(r, {})).status).toBe(404);
    expect(nextAuth).not.toHaveBeenCalled();
  });
  test("credentials callback reaches NextAuth", async () => {
    const res = await POST(req("POST", "https://cockpit.example.com/api/auth/callback/credentials", "cockpit.example.com", "email=a"), {});
    expect(res.status).toBe(200);
    expect(nextAuth).toHaveBeenCalledTimes(1);
  });
  test("session read reaches NextAuth", async () => {
    await GET(req("GET", "https://cockpit.example.com/api/auth/session", "cockpit.example.com"), {});
    expect(nextAuth).toHaveBeenCalledTimes(1);
  });
});

describe("internal host unchanged", () => {
  test("e-mail sign-in passes the rate limiter and reaches NextAuth", async () => {
    const res = await POST(req("POST", "https://imp.intern/api/auth/signin/email", "imp.intern", "email=a%40b.de"), {});
    expect(res.status).toBe(200);
    expect(otpRateLimited).toHaveBeenCalledTimes(1);
    expect(nextAuth).toHaveBeenCalledTimes(1);
  });
  test("Google sign-in reaches NextAuth", async () => {
    await GET(req("GET", "https://imp.intern/api/auth/signin/google", "imp.intern"), {});
    expect(nextAuth).toHaveBeenCalledTimes(1);
  });
});

describe("companion host without AUTH_TRUST_HOST", () => {
  // NextAuth would build its URLs from NEXTAUTH_URL, the internal address.
  test.each([
    ["GET", "/api/auth/session"],
    ["GET", "/api/auth/providers"],
    ["GET", "/api/auth/csrf"],
    ["POST", "/api/auth/callback/credentials"],
    ["POST", "/api/auth/signout"],
  ])("%s %s is 404, never reaches NextAuth, and logs why", async (method, path) => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    for (const value of ["", "false", "1"]) {
      vi.stubEnv("AUTH_TRUST_HOST", value);
      const r = req(method, `https://cockpit.example.com${path}`, "cockpit.example.com", method === "POST" ? "x=1" : undefined);
      const res = method === "POST" ? await POST(r, {}) : await GET(r, {});
      expect(res.status).toBe(404);
      expect(await res.text()).toBe("Not found");
    }
    expect(nextAuth).not.toHaveBeenCalled();
    expect(error).toHaveBeenCalled();
    expect(String(error.mock.calls[0]![0])).toContain("AUTH_TRUST_HOST");
    error.mockRestore();
  });

  test("forwarded companion host is closed the same way", async () => {
    vi.stubEnv("AUTH_TRUST_HOST", "");
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const r = new NextRequest("https://imp.intern/api/auth/session", {
      headers: { host: "imp.intern", "x-forwarded-host": "cockpit.example.com" },
    });
    expect((await GET(r, {})).status).toBe(404);
    expect(nextAuth).not.toHaveBeenCalled();
    error.mockRestore();
  });

  test("the internal host is unaffected", async () => {
    vi.stubEnv("AUTH_TRUST_HOST", "");
    const res = await GET(req("GET", "https://imp.intern/api/auth/session", "imp.intern"), {});
    expect(res.status).toBe(200);
    expect(nextAuth).toHaveBeenCalledTimes(1);
  });
});
