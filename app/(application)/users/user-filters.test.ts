import { describe, expect, test } from "vitest";

import { composeUserFilters } from "./user-filters";

describe("composeUserFilters", () => {
  test("internal scope excludes api and external accounts", () =>
    expect(composeUserFilters({ email: "a" }, "internal")).toEqual([
      { email: { contains: "a" } },
      { type: { ne: "api" } },
      { type: { ne: "external" } },
    ]));

  test("internal scope keeps the role and team filters", () =>
    expect(composeUserFilters({ role: "r", team: "t" }, "internal")).toEqual([
      { role: { eq: "r" } },
      { team: { eq: "t" } },
      { type: { ne: "api" } },
      { type: { ne: "external" } },
    ]));

  test("external scope lists only external accounts", () =>
    expect(
      composeUserFilters({ email: "", role: "r", team: "t" }, "external"),
    ).toEqual([{ type: { eq: "external" } }]));

  test("external scope keeps the email search", () =>
    expect(composeUserFilters({ email: " x " }, "external")).toEqual([
      { email: { contains: "x" } },
      { type: { eq: "external" } },
    ]));

  test("with the external role's id, the external scope lists by role", () =>
    expect(composeUserFilters({ email: " x " }, "external", "ext")).toEqual([
      { email: { contains: "x" } },
      { role: { eq: "ext" } },
    ]));

  test("with the external role's id, the internal scope excludes that role and no longer the type", () =>
    expect(composeUserFilters({ role: "r", team: "t" }, "internal", "ext")).toEqual([
      { role: { eq: "r" } },
      { team: { eq: "t" } },
      { type: { ne: "api" } },
      { role: { ne: "ext" } },
    ]));

  test("the two scopes never overlap, with or without the role id", () => {
    for (const id of [undefined, null, "ext"]) {
      const external = composeUserFilters({}, "external", id).at(-1) as Record<string, { eq?: string }>;
      const internal = composeUserFilters({}, "internal", id).at(-1) as Record<string, { ne?: string }>;
      const field = Object.keys(external)[0]!;
      expect(Object.keys(internal)).toEqual([field]);
      expect(internal[field]!.ne).toBe(external[field]!.eq);
    }
  });
});
