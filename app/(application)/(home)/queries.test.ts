import { describe, expect, it } from "vitest";

import { homeResumeSessionVariables } from "./queries";

const SIDEKICK = "51dec1c0-0000-4000-8000-000000000001";

describe("homeResumeSessionVariables", () => {
  it("keeps the Sidekick's conversations out of the recent sessions", () => {
    expect(
      homeResumeSessionVariables(4, { sidekick: { enabled: true, agentId: SIDEKICK } }),
    ).toEqual({ page: 1, limit: 4, filters: [{ agent: { ne: SIDEKICK } }] });
  });

  it("is exactly today's query when there is no Sidekick", () => {
    expect(homeResumeSessionVariables(4, null)).toEqual({ page: 1, limit: 4 });
    expect(homeResumeSessionVariables(4, {})).toEqual({ page: 1, limit: 4 });
    expect(
      homeResumeSessionVariables(4, { sidekick: { enabled: false, agentId: SIDEKICK } }),
    ).toEqual({ page: 1, limit: 4 });
  });

  it("never sends a non-UUID agent id", () => {
    expect(
      homeResumeSessionVariables(4, { sidekick: { enabled: true, agentId: "sidekick" } }),
    ).toEqual({ page: 1, limit: 4 });
  });
});
