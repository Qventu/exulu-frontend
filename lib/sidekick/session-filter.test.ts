import { describe, expect, test } from "vitest";

import { excludeSidekickSessions, sidekickSessionAgentId } from "./session-filter";

const ID = "51dec1c0-0000-4000-8000-000000000001";
const on = (agentId: unknown) => ({ sidekick: { enabled: true, agentId } }) as never;

describe("excludeSidekickSessions", () => {
  test("an enabled Sidekick with a UUID agent id is excluded with `ne`", () => {
    expect(excludeSidekickSessions(on(ID))).toEqual({ agent: { ne: ID } });
  });

  test("an upper-case UUID is still a UUID", () => {
    expect(excludeSidekickSessions(on(ID.toUpperCase()))).toEqual({
      agent: { ne: ID.toUpperCase() },
    });
  });

  test("no config, no block, or a disabled Sidekick add no filter", () => {
    expect(excludeSidekickSessions(null)).toBeNull();
    expect(excludeSidekickSessions(undefined)).toBeNull();
    expect(excludeSidekickSessions({})).toBeNull();
    expect(excludeSidekickSessions({ sidekick: null } as never)).toBeNull();
    expect(
      excludeSidekickSessions({ sidekick: { enabled: false, agentId: ID } } as never),
    ).toBeNull();
  });

  // The session `agent` column is a uuid: a non-UUID value in the filter
  // fails the whole query, for every user, so it is never sent.
  test.each([
    ["missing", undefined],
    ["null", null],
    ["empty", ""],
    ["a slug", "sidekick"],
    ["a number", 7],
    ["a UUID with extra text", `${ID} OR 1=1`],
    ["a UUID without dashes", ID.replace(/-/g, "")],
  ])("a %s agent id adds no filter", (_label, agentId) => {
    expect(excludeSidekickSessions(on(agentId))).toBeNull();
  });
});

describe("sidekickSessionAgentId", () => {
  test("is the agent id only when the Sidekick is on and the id is a UUID", () => {
    expect(sidekickSessionAgentId(on(ID))).toBe(ID);
    expect(sidekickSessionAgentId(on("sidekick"))).toBeNull();
    expect(sidekickSessionAgentId({ sidekick: { enabled: false, agentId: ID } } as never)).toBeNull();
  });
});
