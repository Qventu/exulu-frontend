/**
 * Titles of the chat sessions behind a page of routine runs. A run carries
 * the id of its session, not the title, so the list asks for the titles of
 * one page in a single request (existing sessions API, `id IN`).
 *
 * Session access applies: a session the viewer may not read is absent from
 * the result and its row falls back to the run's own title.
 */

import { gql } from "@apollo/client";

import type { RoutineRun } from "./types";

export const ROUTINE_RUN_SESSION_TITLES = gql`
  query RoutineRunSessionTitles($ids: [String], $limit: Int!) {
    agent_sessionsPagination(page: 1, limit: $limit, filters: [{ id: { in: $ids } }]) {
      items {
        id
        title
      }
    }
  }
`;

export interface RoutineRunSessionTitlesData {
  agent_sessionsPagination?: {
    items?: Array<{ id: string; title?: string | null }> | null;
  } | null;
}

/** Distinct session ids of the runs, sorted so the same page asks the same question. */
export function runSessionIds(runs: Pick<RoutineRun, "session">[]): string[] {
  const ids = new Set<string>();
  for (const run of runs) {
    if (run.session) ids.add(run.session);
  }
  return [...ids].sort();
}

/** Session id → title, leaving out sessions without one. */
export function sessionTitlesById(
  data?: RoutineRunSessionTitlesData | null,
): Record<string, string> {
  const titles: Record<string, string> = {};
  for (const session of data?.agent_sessionsPagination?.items ?? []) {
    if (session?.id && session.title?.trim()) titles[session.id] = session.title;
  }
  return titles;
}
