/**
 * The activity marker reads three fields off each session row, so the queries
 * that feed the chat list and the chat screen have to ASK for them — a badge
 * that never appears because the field was never selected looks exactly like a
 * badge that has nothing to report.
 */
import { print } from "graphql";
import { describe, expect, it } from "vitest";

import {
  GET_AGENT_SESSIONS,
  GET_AGENT_SESSION_BY_ID,
  MARK_SESSION_SEEN,
  chatSessionFilters,
} from "./queries";

const ACTIVITY_FIELDS = ["generating_since", "last_answer_at", "last_seen_at"];

describe("chat session queries", () => {
  it.each(ACTIVITY_FIELDS)("the session list selects %s", (field) => {
    expect(print(GET_AGENT_SESSIONS)).toContain(field);
  });

  it.each(ACTIVITY_FIELDS)("the single-session query selects %s", (field) => {
    expect(print(GET_AGENT_SESSION_BY_ID)).toContain(field);
  });
});

describe("MARK_SESSION_SEEN", () => {
  it("calls the server-clock mutation, not a generic session update", () => {
    const document = print(MARK_SESSION_SEEN);
    expect(document).toContain("agentSessionMarkSeen");
    expect(document).not.toContain("agent_sessionsUpdateOneById");
  });

  it("takes only the session id, so no client timestamp can be injected", () => {
    expect(print(MARK_SESSION_SEEN)).toContain("$id: ID!");
    expect(print(MARK_SESSION_SEEN)).not.toContain("last_seen_at");
  });
});

// The chat history lists ONE agent's sessions (`agent eq`), so the Sidekick's
// conversations never reach another agent's history, and the Sidekick panel's
// own rail (the same hook, given the Sidekick agent) lists only its own. A
// session shared with the viewer comes back under the backend's access rules:
// nothing here narrows the list to the viewer's own sessions.
describe("chatSessionFilters", () => {
  const SIDEKICK = "51dec1c0-0000-4000-8000-000000000001";

  it("scopes the list to the agent it is given, and leaves out routine runs", () => {
    expect(chatSessionFilters({ agentId: "agent-7" })).toEqual({
      agent: { eq: "agent-7" },
      run: { eq: null },
    });
  });

  it("for the Sidekick panel's rail, includes only the Sidekick's sessions", () => {
    const filters = chatSessionFilters({ agentId: SIDEKICK });
    expect(filters.agent).toEqual({ eq: SIDEKICK });
  });

  it("another agent's history can never include a Sidekick session", () => {
    expect(chatSessionFilters({ agentId: "agent-7" }).agent).toEqual({ eq: "agent-7" });
  });

  it("adds no owner filter, so shared sessions show like the viewer's own", () => {
    const keys = Object.keys(chatSessionFilters({ agentId: SIDEKICK, search: "plan" }));
    expect(keys.sort()).toEqual(["agent", "run", "title"]);
  });

  it("searches titles from three characters", () => {
    expect(chatSessionFilters({ agentId: "a", search: "pl" })).not.toHaveProperty("title");
    expect(chatSessionFilters({ agentId: "a", search: "plan" }).title).toEqual({
      contains: "plan",
    });
  });
});
