"use client";

import { useQuery } from "@apollo/client";
import { GET_SESSION_OPTIMIZATION_SAVINGS } from "./queries";
import type { OptimizationSavings } from "./types";

export function useOptimizationSavings(input: {
  days?: number;
  agentId?: string;
}): {
  data?: OptimizationSavings;
  loading: boolean;
} {
  const { data, loading } = useQuery<{
    sessionOptimizationSavings: OptimizationSavings;
  }>(GET_SESSION_OPTIMIZATION_SAVINGS, {
    variables: { days: input.days, agentId: input.agentId },
    fetchPolicy: "cache-and-network",
  });
  return { data: data?.sessionOptimizationSavings, loading: loading && !data };
}
