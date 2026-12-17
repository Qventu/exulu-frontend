import { describe, expect, test } from "vitest";

import { sidekickToolLabelKey, sidekickWorkingLabelKey } from "./tool-labels";

describe("the Sidekick's settings tools", () => {
  test("the read tool is a read-only label like sidekick_read", () => {
    expect(sidekickToolLabelKey("sidekick_read")).toBe("tools.read");
    expect(sidekickToolLabelKey("sidekick_settings_read")).toBe("tools.settingsRead");
  });

  test("every settings tool has a working label; the change tool has no header label", () => {
    expect(sidekickWorkingLabelKey("sidekick_settings_read")).toBe("tools.settingsReadWorking");
    expect(sidekickWorkingLabelKey("sidekick_settings_set")).toBe("tools.settingsSet");
    expect(sidekickToolLabelKey("sidekick_settings_set")).toBeNull();
  });
});

describe("the Sidekick's integration tools", () => {
  test("the list and the test call are read-only labels, with working labels", () => {
    expect(sidekickToolLabelKey("sidekick_integration_requests")).toBe("tools.integrationRequests");
    expect(sidekickToolLabelKey("sidekick_integration_test")).toBe("tools.integrationTest");
    expect(sidekickWorkingLabelKey("sidekick_integration_requests")).toBe("tools.integrationRequests");
    expect(sidekickWorkingLabelKey("sidekick_integration_test")).toBe("tools.integrationTest");
  });

  test("the approve tool has a card, so only a working label", () => {
    expect(sidekickToolLabelKey("sidekick_integration_decide")).toBeNull();
    expect(sidekickWorkingLabelKey("sidekick_integration_decide")).toBe("tools.integrationDecide");
  });
});
