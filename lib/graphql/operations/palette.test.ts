import { describe, expect, it } from "vitest";

import { paletteSessionFilters } from "./palette";

const SIDEKICK = "51dec1c0-0000-4000-8000-000000000001";
const ON = { sidekick: { enabled: true, agentId: SIDEKICK } };

describe("paletteSessionFilters", () => {
  it("keeps the Sidekick's conversations out of recent sessions", () => {
    expect(paletteSessionFilters(null, ON)).toEqual([{ agent: { ne: SIDEKICK } }]);
  });

  it("keeps them out of the session search too", () => {
    expect(paletteSessionFilters("plan", ON)).toEqual([
      { title: { contains: "plan" } },
      { agent: { ne: SIDEKICK } },
    ]);
  });

  it("is exactly today's filters when there is no Sidekick", () => {
    expect(paletteSessionFilters(null, null)).toBeUndefined();
    expect(paletteSessionFilters("plan", {})).toEqual([{ title: { contains: "plan" } }]);
  });
});
