export type MeasureValues = {
  dedupe_search_hits: boolean;
  search_result_cap_enabled: boolean;
  search_result_cap_tokens: number;
  old_tool_outputs_enabled: boolean;
  old_tool_outputs_turns: number;
  /** A catalogue model name; "" = the agent's own model. */
  utility_model: string;
};

export type OptimizationSettings = {
  licensed: boolean;
  enabled: boolean;
  measures: MeasureValues;
  capRange: { min: number; max: number; step: number };
  turnsRange: { min: number; max: number; step: number };
};

export type { OptimizationSavings } from "@/lib/session-savings/types";

/** What `save` accepts: only the keys present are sent; omitted means leave alone. */
export type OptimizationSettingsPatch = {
  enabled?: boolean;
  measures?: Partial<MeasureValues>;
};
