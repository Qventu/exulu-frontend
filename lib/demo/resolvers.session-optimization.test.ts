import { describe, expect, it } from "vitest";

import {
  GET_SESSION_OPTIMIZATION_SAVINGS,
  GET_SESSION_OPTIMIZATION_SETTINGS,
  SET_SESSION_OPTIMIZATION_SETTINGS,
} from "@/app/(application)/session-optimization/queries";

import { runDemoOperation as run } from "./test-support";

describe("demo session optimization", () => {
  it("answers the settings and savings queries", async () => {
    const settings = (await run(GET_SESSION_OPTIMIZATION_SETTINGS)) as any;
    expect(settings.sessionOptimizationSettings.licensed).toBe(true);
    const savings = (await run(GET_SESSION_OPTIMIZATION_SAVINGS, { days: 7 })) as any;
    expect(savings.sessionOptimizationSavings.days).toBe(7);
    expect(savings.sessionOptimizationSavings.measures).toHaveLength(4);
    expect(
      settings.sessionOptimizationSettings.measures.search_result_cap_enabled,
    ).toBe(false);
    const cap = savings.sessionOptimizationSavings.measures.find(
      (m: any) => m.measure === "search_result_cap",
    );
    expect(cap.tokens).toBe(0);
    expect(settings.sessionOptimizationSettings.turnsRange).toEqual({ min: 1, max: 10, step: 1 });
    expect(savings.sessionOptimizationSavings.utilityCalls).toBe(1240);
    expect(savings.sessionOptimizationSavings.energyLowWh).toBe(700);
    expect(savings.sessionOptimizationSavings.energyHighWh).toBe(10_000);
    expect(savings.sessionOptimizationSavings.energyTableVersion).toBe(1);
    expect(
      savings.sessionOptimizationSavings.measures.some((m: any) => m.measure === "old_tool_outputs"),
    ).toBe(true);
  });

  it("echoes the merged settings so a toggle sticks", async () => {
    const out = (await run(SET_SESSION_OPTIMIZATION_SETTINGS, {
      input: { measures: { search_result_cap_tokens: 30000 } },
    })) as any;
    expect(out.setSessionOptimizationSettings.measures).toEqual({
      dedupe_search_hits: true,
      search_result_cap_enabled: false,
      search_result_cap_tokens: 30000,
      old_tool_outputs_enabled: true,
      old_tool_outputs_turns: 3,
      utility_model: "",
    });
    const on = (await run(SET_SESSION_OPTIMIZATION_SETTINGS, {
      input: { measures: { search_result_cap_enabled: true } },
    })) as any;
    expect(
      on.setSessionOptimizationSettings.measures.search_result_cap_enabled,
    ).toBe(true);
    const again = (await run(GET_SESSION_OPTIMIZATION_SETTINGS)) as any;
    expect(again.sessionOptimizationSettings.measures.search_result_cap_tokens).toBe(30000);
  });
});
