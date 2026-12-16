"use client";

import { gql, useApolloClient, type ApolloClient } from "@apollo/client";
import { useEffect, useState } from "react";

import {
  historicalGroups,
  PERIOD,
  TREND_WEEKS,
  WEEK,
  weeklyCounts,
  type Report,
} from "./adoption";

// Statistics groups on the server. Ask only for account IDs, never the number
// of agent calls (suggestions etc. inflate that number). Grouping needs one
// date range per week. Batch disjoint ranges and await each batch in turn.
const LIMIT = 10_000;
const CURRENT = gql`
  query JourneyCurrentWeek(
    $week: [FilterTracking]!
    $limit: Int!
    $check: Boolean!
  ) {
    trackingOne(
      filters: {
        name: { eq: "count" }
        type: { eq: AGENT_RUN }
        user: { gt: 0 }
      }
      sort: { field: "createdAt", direction: ASC }
    ) @include(if: $check) {
      createdAt
    }
    active: trackingStatistics(filters: $week, groupBy: "user", limit: $limit) {
      group
    }
  }
`;
const WEEKS = gql`
  query JourneyHistoricalWeeks(
    $a: [FilterTracking]!
    $b: [FilterTracking]!
    $c: [FilterTracking]!
    $d: [FilterTracking]
    $four: Boolean!
    $limit: Int!
  ) {
    a: trackingStatistics(filters: $a, groupBy: "user", limit: $limit) {
      group
    }
    b: trackingStatistics(filters: $b, groupBy: "user", limit: $limit) {
      group
    }
    c: trackingStatistics(filters: $c, groupBy: "user", limit: $limit) {
      group
    }
    d: trackingStatistics(filters: $d, groupBy: "user", limit: $limit)
      @include(if: $four) {
      group
    }
  }
`;

function week(name: string, from: number) {
  return [
    {
      name: { eq: name },
      type: { eq: "AGENT_RUN" },
      user: { gt: 0 },
      createdAt: {
        and: [
          { gte: new Date(from).toISOString() },
          { lt: new Date(from + WEEK).toISOString() },
        ],
      },
    },
  ];
}

type Rows = { group: string }[];
export type JourneyActivity = {
  current?: Map<string, number>;
  history?: ReturnType<typeof historicalGroups>;
  unavailable?: boolean;
};

export async function fetchJourneyActivity(
  client: ApolloClient<object>,
  report: Report,
  signal: AbortSignal,
): Promise<JourneyActivity> {
  const { end, start, members } = report;
  const check = !start || start > end - PERIOD - WEEK;
  const options = {
    fetchPolicy: "no-cache" as const,
    context: { fetchOptions: { signal }, queryDeduplication: false },
  };
  const { data } = await client.query<{
    active: Rows;
    trackingOne?: { createdAt: string } | null;
  }>({
    ...options,
    query: CURRENT,
    variables: { week: week("imp_chat_day_v1", end), limit: LIMIT, check },
  });
  const result: JourneyActivity = {};
  // The generic resolver caps results at 10k groups. Never publish a partial
  // population as a smaller adoption rate.
  if (data.active.length < LIMIT) {
    result.current = weeklyCounts(
      members,
      new Set(data.active.map((r) => r.group)),
    );
  }
  const first = Date.parse(data.trackingOne?.createdAt ?? "");
  if (!check || !Number.isFinite(first) || first > end - PERIOD - WEEK)
    return result;

  const weeks: Set<string>[] = [];
  try {
    for (let i = 0; i < TREND_WEEKS; i += 4) {
      signal.throwIfAborted();
      const from = end - (TREND_WEEKS - i) * WEEK;
      const four = i + 3 < TREND_WEEKS;
      const { data: batch } = await client.query<Record<string, Rows>>({
        ...options,
        query: WEEKS,
        variables: {
          a: week("count", from),
          b: week("count", from + WEEK),
          c: week("count", from + 2 * WEEK),
          d: four ? week("count", from + 3 * WEEK) : undefined,
          four,
          limit: LIMIT,
        },
      });
      for (const key of four ? ["a", "b", "c", "d"] : ["a", "b", "c"]) {
        const rows = batch[key];
        if (rows.length >= LIMIT) return { ...result, unavailable: true };
        weeks.push(new Set(rows.map((r) => r.group)));
      }
    }
    result.history = historicalGroups(report, first, weeks);
  } catch {
    signal.throwIfAborted();
    result.unavailable = true;
  }
  return result;
}

// Keep the completed response on the hub across tab changes. Selecting a
// team or a milestone only looks up already-computed aggregates.
export function useJourneyActivity(
  report: Report | undefined,
  enabled: boolean,
) {
  const client = useApolloClient();
  const [response, setResponse] = useState<{
    report: Report;
    activity: JourneyActivity;
  }>();
  const current = response?.report === report ? response?.activity : undefined;
  useEffect(() => {
    if (!enabled || !report || current) return;
    const controller = new AbortController();
    const save = (activity: JourneyActivity) => {
      if (!controller.signal.aborted) setResponse({ report, activity });
    };
    fetchJourneyActivity(client, report, controller.signal).then(save, () =>
      save({ unavailable: true }),
    );
    return () => controller.abort();
  }, [client, report, enabled, current]);
  return current;
}
