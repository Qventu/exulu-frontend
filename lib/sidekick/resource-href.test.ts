import { describe, expect, test } from "vitest";

import { resourceHref } from "./resource-href";

describe("resourceHref", () => {
  test.each([
    ["agent", "/agents/edit/a1"],
    ["skill", "/skills/a1"],
    ["context", "/data/a1"],
    ["routine", "/workflows/a1"],
    ["eval_set", "/evals/a1"],
  ])("%s → %s", (type, href) => {
    expect(resourceHref({ type, id: "a1" })).toBe(href);
  });

  test("an unknown type has no page", () => {
    expect(resourceHref({ type: "prompt", id: "a1" })).toBeNull();
  });

  test("an empty id has no page", () => {
    expect(resourceHref({ type: "agent", id: "" })).toBeNull();
  });

  test("an eval run opens its test set", () => {
    expect(resourceHref({ type: "eval_run", id: "r1", evalSetId: "s1" })).toBe("/evals/s1");
  });

  test("an eval run without its test set has no page", () => {
    expect(resourceHref({ type: "eval_run", id: "r1" })).toBeNull();
    expect(resourceHref({ type: "eval_run", id: "r1", evalSetId: "" })).toBeNull();
  });

  test("the id is encoded as one path segment", () => {
    expect(resourceHref({ type: "agent", id: "a/b c" })).toBe("/agents/edit/a%2Fb%20c");
  });
});
