// @vitest-environment jsdom
//
// RoutineRunsList row names: a run shows the name of its chat (the session
// title, looked up for the whole page in one request) and the name of the
// routine it belongs to.
import { MockedProvider } from "@apollo/client/testing";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import * as React from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import en from "@/messages/en.json";
import { ROUTINE_RUNS } from "@/lib/routine-runs/queries";
import { ROUTINE_RUN_SESSION_TITLES } from "@/lib/routine-runs/session-titles";

vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams() }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

import { RoutineRunsList } from "./runs-list";

beforeAll(() => {
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as never;
});
afterEach(cleanup);

const run = (id: string, session: string | null, subject: string, workflowName: string) => ({
  __typename: "RoutineRun",
  id, job_id: null, state: "completed", trigger: "email", trigger_metadata: { subject }, session, workflow: "wf-1",
  workflowName, agent: "agent-1", error: null, tries: 1, createdAt: null, updatedAt: null,
  inputTokens: null, outputTokens: null, costUsd: null,
  work_status: null, work_status_updated_at: null, work_status_updated_by: null,
});

const runsMock = (items: unknown[]) => ({
  request: { query: ROUTINE_RUNS },
  variableMatcher: () => true,
  maxUsageCount: Number.POSITIVE_INFINITY,
  result: { data: { routineRuns: { __typename: "RoutineRunPage", items, total: items.length } } },
});

/** `calls` records the variables of every title request. */
function titlesMock(items: { id: string; title: string | null }[]) {
  const calls: Record<string, unknown>[] = [];
  const mock = {
    request: { query: ROUTINE_RUN_SESSION_TITLES },
    variableMatcher: () => true,
    maxUsageCount: Number.POSITIVE_INFINITY,
    result: (vars: Record<string, unknown>) => {
      calls.push(vars);
      return {
        data: {
          agent_sessionsPagination: {
            __typename: "Agent_sessionPaginationResult",
            items: items.map((item) => ({ __typename: "agent_session", ...item })),
          },
        },
      };
    },
  };
  return { mock, calls };
}

const show = (mocks: unknown[]) =>
  render(
    <NextIntlClientProvider locale="en" messages={en as never}>
      <MockedProvider mocks={mocks as never}>
        <RoutineRunsList />
      </MockedProvider>
    </NextIntlClientProvider>,
  );

describe("RoutineRunsList row names", () => {
  it("shows the chat name and the routine name of every run, from one title request", async () => {
    const titles = titlesMock([
      { id: "s-1", title: "Renamed chat" },
      { id: "s-2", title: "Second chat" },
    ]);
    show([
      runsMock([
        run("a", "s-1", "Request A", "Quotes"),
        run("b", "s-2", "Request B", "Invoices"),
      ]),
      titles.mock,
    ]);

    expect(await screen.findByText("Renamed chat")).toBeTruthy();
    expect(screen.getByText("Second chat")).toBeTruthy();
    expect(screen.getByText("Quotes")).toBeTruthy();
    expect(screen.getByText("Invoices")).toBeTruthy();
    // The session title replaces the run's own title in the row.
    expect(screen.queryByText("Request A")).toBeNull();
    await waitFor(() => expect(titles.calls).toHaveLength(1));
    expect(titles.calls[0]).toEqual({ ids: ["s-1", "s-2"], limit: 2 });
  });

  it("keeps the run's own title for a session the viewer may not read", async () => {
    const titles = titlesMock([{ id: "s-1", title: "Renamed chat" }]);
    show([
      runsMock([
        run("a", "s-1", "Request A", "Quotes"),
        run("b", "s-2", "Request B", "Quotes"),
      ]),
      titles.mock,
    ]);

    expect(await screen.findByText("Renamed chat")).toBeTruthy();
    expect(screen.getByText("Request B")).toBeTruthy();
    expect(screen.getAllByText("Quotes")).toHaveLength(2);
  });

  it("asks for no titles when no run has a session", async () => {
    const titles = titlesMock([]);
    show([runsMock([run("a", null, "Request A", "Quotes")]), titles.mock]);

    expect(await screen.findByText("Request A")).toBeTruthy();
    expect(screen.getByText("Quotes")).toBeTruthy();
    expect(titles.calls).toHaveLength(0);
  });
});
