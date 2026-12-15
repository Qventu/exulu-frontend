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
