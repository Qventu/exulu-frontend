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
});
