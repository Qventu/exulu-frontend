// Unit tests for the session-title lookup helpers of the runs list.
// No React, no Apollo — vitest node environment.

import { describe, expect, it } from "vitest";

import { runSessionIds, sessionTitlesById } from "@/lib/routine-runs/session-titles";

describe("runSessionIds", () => {
  it("returns the distinct session ids in a stable order, skipping runs without a session", () => {
    expect(
      runSessionIds([
        { session: "s-2" },
        { session: null },
        { session: "s-1" },
        { session: "s-2" },
        {},
      ]),
    ).toEqual(["s-1", "s-2"]);
  });

  it("is empty for a page without sessions", () => {
    expect(runSessionIds([{ session: null }])).toEqual([]);
  });
});

describe("sessionTitlesById", () => {
  it("maps session id to title and leaves out untitled sessions", () => {
    expect(
      sessionTitlesById({
        agent_sessionsPagination: {
          items: [
            { id: "s-1", title: "First chat" },
            { id: "s-2", title: null },
            { id: "s-3", title: "  " },
          ],
        },
      }),
    ).toEqual({ "s-1": "First chat" });
  });

  it("is empty without data", () => {
    expect(sessionTitlesById(undefined)).toEqual({});
    expect(sessionTitlesById({ agent_sessionsPagination: null })).toEqual({});
  });
});
