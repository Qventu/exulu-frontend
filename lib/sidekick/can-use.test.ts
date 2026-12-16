import { describe, expect, test } from "vitest";

import { canUseSidekick, type SidekickUser } from "./can-use";

const ON = { sidekick: { enabled: true } };

const user = (overrides: Partial<SidekickUser> = {}): SidekickUser => ({
  super_admin: false,
  role: { name: "editor", agents: "read" },
  ...overrides,
});

describe("canUseSidekick", () => {
  test("a super admin may use it", () => {
    expect(canUseSidekick(user({ super_admin: true }), ON)).toBe(true);
  });

  test("a role with agents write may use it", () => {
    expect(
      canUseSidekick(user({ role: { name: "editor", agents: "write" } }), ON),
    ).toBe(true);
  });

  test("a role with agents read may not", () => {
    expect(
      canUseSidekick(user({ role: { name: "editor", agents: "read" } }), ON),
    ).toBe(false);
  });

  test("an agents-scoped key may not, even with agents write", () => {
    expect(
      canUseSidekick(
        user({
          scope_mode: "agents",
          role: { name: "editor", agents: "write" },
        }),
        ON,
      ),
    ).toBe(false);
  });

  test("the external role may not, even with agents write", () => {
    expect(
      canUseSidekick(user({ role: { name: "external", agents: "write" } }), ON),
    ).toBe(false);
  });

  test("no user may not", () => {
    expect(canUseSidekick(undefined, ON)).toBe(false);
  });

  test("without the licence nobody may, a super admin included", () => {
    const admin = user({ super_admin: true });
    expect(canUseSidekick(admin, {})).toBe(false);
    expect(canUseSidekick(admin, { sidekick: { enabled: false } })).toBe(false);
  });
});
