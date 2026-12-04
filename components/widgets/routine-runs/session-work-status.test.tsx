// @vitest-environment jsdom
//
// SessionWorkStatus — the runs list's work-status control inside the chat
// view of a routine run.
import { MockedProvider } from "@apollo/client/testing";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import * as React from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import en from "@/messages/en.json";
import {
  ROUTINE_RUN_WORK_STATUS_FOR_SESSION,
  SET_ROUTINE_RUN_WORK_STATUS,
} from "@/lib/routine-runs/queries";

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

import { SessionWorkStatus } from "./session-work-status";

beforeAll(() => {
  // Radix menus measure and capture pointers; jsdom implements neither.
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as never;
  Element.prototype.scrollIntoView ??= () => {};
  Element.prototype.hasPointerCapture ??= () => false;
  Element.prototype.releasePointerCapture ??= () => {};
});
afterEach(cleanup);

const STATUSES = {
  statuses: [
    { key: "new", label: "New", color: "gray" },
    { key: "in_review", label: "In review", color: "blue" },
    { key: "done", label: "Done", color: "green", done: true },
  ],
  default: "new",
};

const run = (status: string | null) => ({
  id: "jr-1", job_id: null, state: "completed", trigger: "email", trigger_metadata: null, session: "s1", workflow: "wf-1",
  workflowName: "Quotes", agent: "agent-1", error: null, tries: 1, createdAt: null, updatedAt: null, inputTokens: null,
  outputTokens: null, costUsd: null, work_status: status, work_status_updated_at: null, work_status_updated_by: null,
});

const lookup = (result: unknown) => ({
  request: { query: ROUTINE_RUN_WORK_STATUS_FOR_SESSION, variables: { session: "s1" } },
  result: { data: { routineRunForSession: result } },
});

const show = (mocks: unknown[], refreshSignal?: unknown) =>
  render(
    <NextIntlClientProvider locale="en" messages={en as never}>
      <MockedProvider mocks={mocks as never}>
        <SessionWorkStatus sessionId="s1" refreshSignal={refreshSignal} />
      </MockedProvider>
    </NextIntlClientProvider>,
  );

const trigger = () => screen.findByRole("button", { name: new RegExp(en.routineRuns.workStatus.label) });

describe("SessionWorkStatus", () => {
  it("shows the status of the session's run", async () => {
    show([lookup({ run: run("in_review"), work_statuses: STATUSES })]);
    expect((await trigger()).textContent).toContain("In review");
  });

  it("renders nothing for a session without a readable run", async () => {
    const { container } = show([lookup(null)]);
    await waitFor(() => expect(container.querySelector("button")).toBeNull());
    expect(container.textContent).toBe("");
  });

  it("renders nothing when the routine defines no statuses", async () => {
    const { container } = show([lookup({ run: run(null), work_statuses: { statuses: [], default: null } })]);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(container.querySelector("button")).toBeNull();
  });

  it("renders nothing when the backend does not know the lookup", async () => {
    const { container } = show([
      {
        request: { query: ROUTINE_RUN_WORK_STATUS_FOR_SESSION, variables: { session: "s1" } },
        error: new Error('Cannot query field "routineRunForSession" on type "Query".'),
      },
    ]);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(container.querySelector("button")).toBeNull();
  });

  it("sets a status from the chat view and keeps showing it", async () => {
    show([
      lookup({ run: run("new"), work_statuses: STATUSES }),
      {
        request: { query: SET_ROUTINE_RUN_WORK_STATUS, variables: { id: "jr-1", status: "done" } },
        result: { data: { setRoutineRunWorkStatus: run("done") } },
      },
    ]);
    const button = await trigger();
    button.focus();
    fireEvent.keyDown(button, { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Done" }));
    await waitFor(async () => expect((await trigger()).textContent).toContain("Done"));
  });

  it("reloads the run when a turn has ended, so a status the agent set shows up", async () => {
    const mocks = [
      lookup({ run: run("new"), work_statuses: STATUSES }),
      lookup({ run: run("in_review"), work_statuses: STATUSES }),
    ];
    const view = show(mocks, 2);
    expect((await trigger()).textContent).toContain("New");
    view.rerender(
      <NextIntlClientProvider locale="en" messages={en as never}>
        <MockedProvider mocks={mocks as never}>
          <SessionWorkStatus sessionId="s1" refreshSignal={4} />
        </MockedProvider>
      </NextIntlClientProvider>,
    );
    await waitFor(async () => expect((await trigger()).textContent).toContain("In review"));
  });
});
