import { describe, expect, it } from "vitest";

import { projectSessionFilters } from "./queries";

const SIDEKICK = "51dec1c0-0000-4000-8000-000000000001";

describe("projectSessionFilters", () => {
  it("lists the project's sessions without the Sidekick's", () => {
    expect(
      projectSessionFilters("p-1", { sidekick: { enabled: true, agentId: SIDEKICK } }),
    ).toEqual([{ project: { eq: "p-1" } }, { agent: { ne: SIDEKICK } }]);
  });

  it("is exactly today's filter when there is no Sidekick", () => {
    expect(projectSessionFilters("p-1", null)).toEqual([{ project: { eq: "p-1" } }]);
    expect(
      projectSessionFilters("p-1", { sidekick: { enabled: false, agentId: SIDEKICK } }),
    ).toEqual([{ project: { eq: "p-1" } }]);
  });

  it("never sends a non-UUID agent id", () => {
    expect(
      projectSessionFilters("p-1", { sidekick: { enabled: true, agentId: "" } }),
    ).toEqual([{ project: { eq: "p-1" } }]);
  });
});
