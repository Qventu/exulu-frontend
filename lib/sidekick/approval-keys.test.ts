import { describe, expect, test } from "vitest";

import {
  SIDEKICK_UPDATE_TOOL,
  hiddenApprovalRow,
  sidekickUpdateApprovalKeys,
  withoutRevokedKeys,
} from "./approval-keys";

describe("Sidekick approval keys", () => {
  test("allowing an update for the chat stores the tool key and the agent-scoped key", () => {
    expect(sidekickUpdateApprovalKeys("a1")).toEqual([
      "tool-sidekick_agent_update",
      "tool-sidekick_agent_update:a1",
    ]);
  });

  test("revoking the update tool removes every key it stored", () => {
    const list = ["tool-bash", SIDEKICK_UPDATE_TOOL, `${SIDEKICK_UPDATE_TOOL}:a1`, `${SIDEKICK_UPDATE_TOOL}:a2`];
    expect(withoutRevokedKeys(list, SIDEKICK_UPDATE_TOOL)).toEqual(["tool-bash"]);
    expect(withoutRevokedKeys(list, `${SIDEKICK_UPDATE_TOOL}:a1`)).toEqual(["tool-bash"]);
  });

  test("revoking any other tool removes only that key", () => {
    const list = ["tool-bash", "tool-web", SIDEKICK_UPDATE_TOOL];
    expect(withoutRevokedKeys(list, "tool-bash")).toEqual(["tool-web", SIDEKICK_UPDATE_TOOL]);
  });

  test("an agent-scoped key is folded into its tool's row while that row is shown", () => {
    const list = [SIDEKICK_UPDATE_TOOL, `${SIDEKICK_UPDATE_TOOL}:a1`];
    expect(hiddenApprovalRow(`${SIDEKICK_UPDATE_TOOL}:a1`, list)).toBe(true);
    expect(hiddenApprovalRow(SIDEKICK_UPDATE_TOOL, list)).toBe(false);
    expect(hiddenApprovalRow(`${SIDEKICK_UPDATE_TOOL}:a1`, [`${SIDEKICK_UPDATE_TOOL}:a1`])).toBe(false);
    expect(hiddenApprovalRow("tool-bash", list)).toBe(false);
  });
});
