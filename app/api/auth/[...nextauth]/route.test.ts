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
