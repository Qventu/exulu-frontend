"use client";

/**
 * Data hooks for the admin "Session optimization" feature. Components never
 * call useQuery inline; saves mutate, then refetch (no optimistic writes).
 */
import { useMutation, useQuery } from "@apollo/client";

import {
  GET_SESSION_OPTIMIZATION_SAVINGS,
  GET_SESSION_OPTIMIZATION_SETTINGS,
  SET_SESSION_OPTIMIZATION_SETTINGS,
} from "./queries";
import type {
  MeasureValues,
  OptimizationSavings,
  OptimizationSettings,
  OptimizationSettingsPatch,
} from "./types";

const MEASURE_KEYS: (keyof MeasureValues)[] = [
  "dedupe_search_hits",
  "search_result_cap_enabled",
  "search_result_cap_tokens",
  "old_tool_outputs_enabled",
  "old_tool_outputs_turns",
  "utility_model",
];

export function useOptimizationSettings(): {
  data?: OptimizationSettings;
  loading: boolean;
  save: (patch: OptimizationSettingsPatch) => Promise<void>;
} {
  const { data, loading, refetch } = useQuery<{
    sessionOptimizationSettings: OptimizationSettings;
  }>(GET_SESSION_OPTIMIZATION_SETTINGS, { fetchPolicy: "cache-and-network" });
  const [mutate] = useMutation(SET_SESSION_OPTIMIZATION_SETTINGS);

  return {
    data: data?.sessionOptimizationSettings,
    loading: loading && !data,
    save: async (patch) => {
      const input: OptimizationSettingsPatch = {};
      if (patch.enabled !== undefined) input.enabled = patch.enabled;
      if (patch.measures) {
        const measures: NonNullable<OptimizationSettingsPatch["measures"]> = {};
        // Copy only the keys the patch actually carries (undefined = leave alone).
        for (const key of MEASURE_KEYS) {
          if (patch.measures[key] !== undefined) {
            (measures as Record<string, unknown>)[key] = patch.measures[key];
          }
        }
        input.measures = measures;
      }
      await mutate({ variables: { input } });
      await refetch();
    },
  };
}

export function useOptimizationSavings(input: { days?: number; agentId?: string }): {
  data?: OptimizationSavings;
  loading: boolean;
} {
  const { data, loading } = useQuery<{ sessionOptimizationSavings: OptimizationSavings }>(
    GET_SESSION_OPTIMIZATION_SAVINGS,
    {
      variables: { days: input.days, agentId: input.agentId },
      fetchPolicy: "cache-and-network",
    },
  );
  return { data: data?.sessionOptimizationSavings, loading: loading && !data };
}

/**
 * Share of one measure for display: tokens / (savedTokens + inputTokens), as a
 * whole-number percent; null when there is no traffic or the measure is absent.
 */
export function measureShare(savings: OptimizationSavings, measure: string): number | null {
  const entry = savings.measures.find((m) => m.measure === measure);
  const total = savings.savedTokens + savings.inputTokens;
  if (!entry || total === 0) return null;
  return Math.round((entry.tokens / total) * 100);
}
