export type MeasureValues = {
  dedupe_search_hits: boolean;
  search_result_cap_enabled: boolean;
  search_result_cap_tokens: number;
};

export type OptimizationSettings = {
  licensed: boolean;
  enabled: boolean;
  measures: MeasureValues;
  capRange: { min: number; max: number; step: number };
};

export type OptimizationSavings = {
  days: number;
  inputTokens: number;
  savedTokens: number;
  savedShare: number;
  measures: { measure: string; tokens: number; alwaysOn: boolean }[];
};

/** What `save` accepts: only the keys present are sent; omitted means leave alone. */
export type OptimizationSettingsPatch = {
  enabled?: boolean;
  measures?: Partial<MeasureValues>;
};
