import { describe, expect, test } from "vitest";

import { externalUserInput, validateExternalUser } from "./external-user";

describe("external user", () => {
  test("creates type and role external, verified, with team and password", () =>
    expect(
      externalUserInput({
        email: " Anna@Porsche.DE ",
        password: "x".repeat(12),
        teamId: "t1",
        roleId: "r-ext",
        now: new Date("2026-12-02T10:00:00Z"),
      }),
    ).toEqual({
      email: "anna@porsche.de",
      password: "x".repeat(12),
      type: "external",
      role: "r-ext",
      team: "t1",
      emailVerified: "2026-12-02T10:00:00.000Z",
    }));

  test("validation", () => {
    const ok = { email: "a@b.de", password: "x".repeat(12), teamId: "t", roleId: "r" };
    expect(validateExternalUser(ok)).toBeNull();
    expect(validateExternalUser({ ...ok, teamId: null })).toBe("teamRequired");
    expect(validateExternalUser({ ...ok, password: "short" })).toBe("passwordTooShort");
    expect(validateExternalUser({ ...ok, roleId: null })).toBe("roleMissing");
    expect(validateExternalUser({ ...ok, email: "nope" })).toBe("emailInvalid");
  });
});
