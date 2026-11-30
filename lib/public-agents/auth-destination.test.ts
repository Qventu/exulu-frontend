import { describe, expect, it } from "vitest";

import { authDestination, linkPageAuthUrl, linkPagePath } from "./auth-destination";

describe("authDestination", () => {
  it("returns to the link page for the allowlisted keyword", () => {
    expect(authDestination("a b", "whatsapp-link")).toBe("/public/agents/a%20b/link/whatsapp");
  });

  it.each([
    undefined,
    "",
    "https://evil.example",
    "//evil.example",
    "/login",
    ["whatsapp-link", "y"],
  ])("falls back to the agent page for next=%j", (next) => {
    expect(authDestination("x", next)).toBe("/public/agents/x");
  });
});

describe("link page urls", () => {
  it("builds the sign-in url that returns to the link page", () => {
    expect(linkPageAuthUrl("x")).toBe("/public/agents/x/auth?next=whatsapp-link");
  });

  it("builds the link page path", () => {
    expect(linkPagePath("x")).toBe("/public/agents/x/link/whatsapp");
  });
});
