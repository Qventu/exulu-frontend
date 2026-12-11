import { describe, expect, it } from "vitest";

import {
  BUDGET_ENTITY_TYPES,
  BUDGET_TABS,
  budgetTabEntityType,
  isBudgetTab,
} from "./budget";

describe("budget tabs", () => {
  it("offers API keys as their own tab, next to users", () => {
    expect(BUDGET_TABS.slice(0, 2)).toEqual(["user", "key"]);
  });

  it("writes an API key's budget as a user budget", () => {
    // A key is a users row; the backend has no "key" entity type.
    expect(budgetTabEntityType("key")).toBe("user");
  });

  it("maps every other tab to the entity type of the same name", () => {
    for (const { type } of BUDGET_ENTITY_TYPES) {
      expect(budgetTabEntityType(type)).toBe(type);
      expect(isBudgetTab(type)).toBe(true);
    }
  });

  it("accepts ?type=key and rejects unknown values", () => {
    expect(isBudgetTab("key")).toBe(true);
    expect(isBudgetTab("workflow_template")).toBe(false);
    expect(isBudgetTab(null)).toBe(false);
  });
});
