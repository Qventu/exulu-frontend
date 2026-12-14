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

export type OptimizationSavings = {
  days: number;
  inputTokens: number;
  savedTokens: number;
  savedShare: number;
  /** Auxiliary calls that ran on the utility model: a count, not part of the saved share. */
  utilityCalls: number;
  /** Estimated electricity saved, low and high, in Wh; 0 = no estimate (nothing recorded or unlicensed). */
  energyLowWh: number;
  energyHighWh: number;
  energyTableVersion: number;
  measures: { measure: string; tokens: number; alwaysOn: boolean }[];
};

/** What `save` accepts: only the keys present are sent; omitted means leave alone. */
export type OptimizationSettingsPatch = {
  enabled?: boolean;
  measures?: Partial<MeasureValues>;
};
