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

describe("the Sidekick's connector tools", () => {
  test("the three without a card are read-only labels, all six have a working label", () => {
    for (const [name, key] of [
      ["sidekick_connector_app", "tools.connectorApp"],
      ["sidekick_connector_tools", "tools.connectorTools"],
      ["sidekick_connector_test", "tools.connectorTest"],
    ] as const) {
      expect(sidekickToolLabelKey(name)).toBe(key);
      expect(sidekickWorkingLabelKey(name)).toBe(key);
    }
    expect(sidekickWorkingLabelKey("sidekick_connector_propose")).toBe("tools.connectorPropose");
    expect(sidekickWorkingLabelKey("sidekick_connector_review")).toBe("tools.connectorReview");
    expect(sidekickWorkingLabelKey("sidekick_connector_remove")).toBe("tools.connectorRemove");
  });

  test("the three with a card have no header label", () => {
    for (const name of ["sidekick_connector_propose", "sidekick_connector_review", "sidekick_connector_remove"]) {
      expect(sidekickToolLabelKey(name)).toBeNull();
    }
  });
});
