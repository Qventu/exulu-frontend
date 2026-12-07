// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import enMessages from "@/messages/en.json";

const authCheck = vi.hoisted(() => vi.fn());
const redirect = vi.hoisted(() =>
  vi.fn((to: string) => {
    throw new Error(`REDIRECT ${to}`);
  }),
);
const requestHeaders = vi.hoisted(() => ({ value: new Headers() }));
const signOut = vi.hoisted(() => vi.fn());

vi.mock("@/lib/server-side-auth-check", () => ({ serverSideAuthCheck: authCheck }));
vi.mock("next/navigation", () => ({ redirect }));
vi.mock("next/headers", () => ({ headers: async () => requestHeaders.value }));
vi.mock("next-auth/react", () => ({ signOut }));
vi.mock("@/app/(authentication)/login/login", () => ({ default: () => <p>login form</p> }));

import LoginPage from "./page";

const SIGNED_IN = "You are signed in. Open the link to the artifact you were given.";

const open = async (host: string, destination?: string) => {
  requestHeaders.value = new Headers({ host });
  const page = await LoginPage({ searchParams: Promise.resolve(destination ? { destination } : {}) });
  render(<NextIntlClientProvider locale="en" messages={enMessages}>{page}</NextIntlClientProvider>);
};

beforeEach(() => {
  vi.stubEnv("EXULU_COMPANION_HOST", "cockpit.example.com");
  vi.stubEnv("EXULU_INTERNAL_HOST", "imp.intern");
  authCheck.mockReset();
  redirect.mockClear();
  signOut.mockClear();
});

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

describe("/login on the companion host", () => {
  test("signed in without a destination: the signed-in state with sign-out, no redirect", async () => {
    authCheck.mockResolvedValue({ id: 1 });
    await open("cockpit.example.com");
    expect(redirect).not.toHaveBeenCalled();
    expect(screen.getByText(SIGNED_IN)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    expect(signOut).toHaveBeenCalledWith({ callbackUrl: "/login" });
  });

  test("signed in with a destination: redirect there", async () => {
    authCheck.mockResolvedValue({ id: 1 });
    await expect(open("cockpit.example.com", "/artifacts/x")).rejects.toThrow("REDIRECT /artifacts/x");
  });

  test("not signed in: the form", async () => {
    authCheck.mockResolvedValue(null);
    await open("cockpit.example.com");
    expect(screen.getByText("login form")).toBeTruthy();
  });
});

describe("/login on other hosts", () => {
  test("signed in without a destination: redirect to / as before", async () => {
    authCheck.mockResolvedValue({ id: 1 });
    await expect(open("imp.intern")).rejects.toThrow("REDIRECT /");
  });
});
