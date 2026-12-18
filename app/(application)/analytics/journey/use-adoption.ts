"use client";

import { gql, useApolloClient, type ApolloClient } from "@apollo/client";
import { useContext, useEffect, useState } from "react";
import type { DocumentNode } from "graphql";

import { ConfigContext } from "@/components/shell/config-context";
import {
  monday,
  PERIOD,
  report,
  TREND_WEEKS,
  WEEK,
  type Account,
  type Entity,
  type Observation,
  type Report,
} from "./adoption";

// Keep a single root per operation. The generic resolver projects the first
// root selection into SQL. No chat messages or feedback text are requested.
const ACCOUNTS = gql`
  query JourneyRoster($page: Int!, $limit: Int!) {
    rows: usersPagination(
      page: $page
      limit: $limit
      sort: { field: "id", direction: ASC }
    ) {
      items {
        id
        name
        firstname
        lastname
        email
        type
        team
        role
        createdAt
      }
      pageInfo {
        hasNextPage
      }
    }
  }
`;
const TEAMS = gql`
  query JourneyTeams($page: Int!, $limit: Int!) {
    rows: teamsPagination(
      page: $page
      limit: $limit
      sort: { field: "id", direction: ASC }
    ) {
      items {
        id
        name
      }
      pageInfo {
        hasNextPage
      }
    }
  }
`;
const ROLES = gql`
  query JourneyRoles($page: Int!, $limit: Int!) {
    rows: rolesPagination(
      page: $page
      limit: $limit
      sort: { field: "id", direction: ASC }
    ) {
      items {
        id
        name
      }
      pageInfo {
        hasNextPage
      }
    }
  }
`;
const PROJECTS = gql`
  query JourneyProjects($page: Int!, $limit: Int!) {
    rows: projectsPagination(
      page: $page
      limit: $limit
      sort: { field: "id", direction: ASC }
    ) {
      items {
        id
        name
      }
      pageInfo {
        hasNextPage
      }
    }
  }
`;
const AGENTS = gql`
  query JourneyAgents($page: Int!, $limit: Int!) {
    rows: agentsPagination(
      page: $page
      limit: $limit
      sort: { field: "id", direction: ASC }
    ) {
      items {
        id
        name
      }
      pageInfo {
        hasNextPage
      }
    }
  }
`;
const START = gql`
  query JourneyFirstObservation($name: String!) {
    trackingOne(
      filters: { name: { eq: $name }, type: { eq: AGENT_RUN } }
      sort: { field: "createdAt", direction: ASC }
    ) {
      createdAt
    }
  }
`;
const DAYS = gql`
  query JourneyDays(
    $page: Int!
    $limit: Int!
    $name: String!
    $from: Date!
    $until: Date!
  ) {
    rows: trackingPagination(
      page: $page
      limit: $limit
      sort: { field: "id", direction: ASC }
      filters: {
        name: { eq: $name }
        type: { eq: AGENT_RUN }
        createdAt: { and: [{ gte: $from }, { lt: $until }] }
      }
    ) {
      items {
        user
        project
        label
        createdAt
      }
      pageInfo {
        hasNextPage
      }
    }
  }
`;
const VOTES = gql`
  query JourneyVotes($page: Int!, $limit: Int!, $from: Date!, $until: Date!) {
    rows: feedbackPagination(
      page: $page
      limit: $limit
      sort: { field: "id", direction: ASC }
      filters: { createdAt: { and: [{ gte: $from }, { lt: $until }] } }
    ) {
      items {
        agent
        score
      }
      pageInfo {
        hasNextPage
      }
    }
  }
`;

type Client = ApolloClient<object>;
type Vote = { agent: string; score: number };
const iso = (value: number) => new Date(value).toISOString();

async function pages<T>(
  client: Client,
  query: DocumentNode,
  signal: AbortSignal,
  variables: Record<string, string> = {},
) {
  const rows: T[] = [];
  for (let page = 1; ; page++) {
    signal.throwIfAborted();
    const { data } = await client.query<{
      rows: { items: T[]; pageInfo: { hasNextPage: boolean } };
    }>({
      query,
      variables: { ...variables, page, limit: 5000 },
      fetchPolicy: "no-cache",
      context: { fetchOptions: { signal }, queryDeduplication: false },
    });
    rows.push(...data.rows.items);
    if (!data.rows.pageInfo.hasNextPage) return rows;
    if (!data.rows.items.length) throw new Error("Missing analytics page");
  }
}

async function observations(client: Client, end: number, signal: AbortSignal) {
  // During rollout the ledger can show historical streaming activity. Never
  // mix ledger days with completed answers or infer projects/capabilities.
  for (const name of ["imp_chat_day_v1", "optimization_input_tokens"]) {
    signal.throwIfAborted();
    const { data } = await client.query<{
      trackingOne: { createdAt: string } | null;
    }>({
      query: START,
      variables: { name },
      fetchPolicy: "no-cache",
      context: { fetchOptions: { signal }, queryDeduplication: false },
    });
    if (!data.trackingOne) continue;
    const start = Date.parse(data.trackingOne.createdAt);
    if (!Number.isFinite(start)) throw new Error("Invalid observation date");
    if (start >= end) continue;
    const days = await pages<Observation>(client, DAYS, signal, {
      name,
      from: iso(end - TREND_WEEKS * WEEK),
      until: iso(end),
    });
    return { days, start, proxy: name === "optimization_input_tokens" };
  }
  return { days: [], start: null, proxy: false };
}

export async function fetchReport(
  client: Client,
  rbac: boolean,
  end: number,
  signal: AbortSignal,
) {
  const [accounts, teams, roles, projects, agents, activity] =
    await Promise.all([
      pages<Account>(client, ACCOUNTS, signal),
      rbac ? pages<Entity>(client, TEAMS, signal) : [],
      rbac ? pages<Entity>(client, ROLES, signal) : [],
      pages<Entity>(client, PROJECTS, signal),
      pages<Entity>(client, AGENTS, signal),
      observations(client, end, signal),
    ]);
  return report({ accounts, teams, roles, projects, agents, ...activity, end });
}

export function useAdoption(enabled: boolean) {
  const client = useApolloClient();
  const rbac = useContext(ConfigContext)?.entitlements?.rbac === true;
  const end = monday();
  const [response, setResponse] = useState<{
    client: Client;
    rbac: boolean;
    end: number;
    data?: Report;
  }>();
  const current =
    response?.client === client &&
    response.rbac === rbac &&
    response.end === end
      ? response
      : undefined;
  useEffect(() => {
    if (!enabled || current) return;
    const controller = new AbortController();
    fetchReport(client, rbac, end, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted)
          setResponse({ client, rbac, end, data });
      })
      .catch(() => {
        if (!controller.signal.aborted) setResponse({ client, rbac, end });
      });
    return () => controller.abort();
  }, [client, enabled, current, rbac, end]);
  return {
    data: current?.data,
    error: !!current && !current.data,
    end,
    retry: () => setResponse(undefined),
  };
}

export function useVotes(end: number, requested: boolean) {
  const client = useApolloClient();
  const licensed =
    useContext(ConfigContext)?.entitlements?.["agent-feedback"] === true;
  const enabled = licensed && requested;
  const [votes, setVotes] = useState<Map<string, [number, number]>>();
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    pages<Vote>(client, VOTES, controller.signal, {
      from: iso(end - PERIOD),
      until: iso(end),
    })
      .then((rows) => {
        const totals = new Map<string, [number, number]>();
        for (const row of rows) {
          if (row.score !== 1 && row.score !== 0) continue;
          const pair = totals.get(row.agent) ?? [0, 0];
          pair[row.score]++;
          totals.set(row.agent, pair);
        }
        if (!controller.signal.aborted) setVotes(totals);
      })
      .catch(() => {
        if (!controller.signal.aborted) setVotes(undefined);
      });
    return () => controller.abort();
  }, [client, enabled, end]);
  return enabled ? votes : undefined;
}
