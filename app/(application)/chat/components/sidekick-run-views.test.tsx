// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { DynamicToolUIPart } from "ai";
import { NextIntlClientProvider } from "next-intl";
import * as React from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/evals",
}));

vi.mock("@apollo/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@apollo/client")>();
  return { ...actual, useQuery: vi.fn(() => ({ data: undefined, loading: false })) };
});

import { UserContext } from "@/app/(application)/authenticated";
import { ConfigContext, type ConfigContextType } from "@/components/shell/config-context";
import { SidekickProvider, useSidekick } from "@/components/sidekick/sidekick-provider";
import { resetChangeTracking } from "@/lib/sidekick/change-tracking";
import en from "@/messages/en.json";

import { SidekickOpCard } from "./sidekick-op-card";
import { EvalRunView, RoutineRunView } from "./sidekick-run-views";

const CONFIG = {
  backend: "http://backend",
  sidekick: { enabled: true, recommendedModel: null, agentId: "sk-agent" },
} as unknown as ConfigContextType;
const ADMIN = { id: 1, super_admin: true, role: { name: "admin", agents: "write" } };

function ChangeProbe({ onChange }: { onChange: (ref: { type: string; id: string }) => void }) {
  const { onChanged } = useSidekick();
  React.useEffect(() => onChanged(onChange), [onChanged, onChange]);
  return null;
}

function Tree({ children }: { children: React.ReactNode }) {
  return (
    <NextIntlClientProvider locale="en" messages={en}>
      <UserContext.Provider value={{ user: ADMIN }}>
        <ConfigContext.Provider value={CONFIG}>
          <SidekickProvider user={ADMIN}>{children}</SidekickProvider>
        </ConfigContext.Provider>
      </UserContext.Provider>
    </NextIntlClientProvider>
  );
}

const Intl = ({ children }: { children: React.ReactNode }) => (
  <NextIntlClientProvider locale="en" messages={en}>
    {children}
  </NextIntlClientProvider>
);

const evalInput = { evalSetId: "s1", agentId: "a1" };
const routineInput = { routineId: "r1" };

const asking = (tool: string, input: Record<string, unknown>, id = "call-1") =>
  ({ type: `tool-${tool}`, toolCallId: id, state: "approval-requested", input, approval: { id: "ap-1" } }) as unknown as DynamicToolUIPart;
const progressPart = (tool: string, input: Record<string, unknown>, output: unknown, id = "call-1") =>
  ({
    type: `tool-${tool}`,
    toolCallId: id,
    state: "output-available",
    preliminary: true,
    input,
    approval: { id: "ap-1", approved: true },
    output,
  }) as unknown as DynamicToolUIPart;
const finalPart = (tool: string, input: Record<string, unknown>, output: unknown, id = "call-1") =>
  ({
    type: `tool-${tool}`,
    toolCallId: id,
    state: "output-available",
    input,
    approval: { id: "ap-1", approved: true },
    output,
  }) as unknown as DynamicToolUIPart;

const progress = (cases: Array<{ id: string; name: string; state: string; score?: number }>, done: number) => ({
  type: "sidekick_eval_progress",
  evalRunId: "e1",
  evalSetId: "s1",
  total: cases.length,
  done,
  cases,
});

const results = (extra: Record<string, unknown> = {}) => ({
  type: "sidekick_eval_results",
  resource: { type: "eval_run", id: "e1", label: "Refunds on Support", evalSetId: "s1" },
  passThreshold: 70,
  total: 3,
  passed: 1,
  failed: 1,
  errored: 1,
  open: 0,
  cases: [
    { id: "c1", name: "Late refund", state: "passed", score: 90, question: "Where is my refund?", expected: "Within 5 days.", answer: "It arrives within five days." },
    { id: "c2", name: "Broken item", state: "failed", score: 20, question: "It broke.", expected: "Offer a replacement.", answer: "Sorry to hear that." },
    { id: "c3", name: "Lost parcel", state: "error", question: "Lost?", expected: "Open a claim.", error: "The judge did not answer." },
  ],
  result: "1 of 3 cases passed.",
  ...extra,
});

const rowNames = () => within(screen.getByRole("list", { name: "Test cases" })).getAllByRole("listitem").map((li) => li.textContent);

beforeEach(() => resetChangeTracking());
afterEach(cleanup);

describe("eval run: live progress", () => {
  test("three cases in three states render three rows with their accessible states", () => {
    render(
      <Intl>
        <EvalRunView
          progress={progress(
            [
              { id: "c1", name: "Late refund", state: "passed", score: 90 },
              { id: "c2", name: "Broken item", state: "running" },
              { id: "c3", name: "Lost parcel", state: "waiting" },
            ],
            1,
          ) as never}
        />
      </Intl>,
    );
    expect(rowNames()).toHaveLength(3);
    expect(screen.getByRole("img", { name: "Passed" })).toBeTruthy();
    expect(screen.getByRole("img", { name: "Running" })).toBeTruthy();
    expect(screen.getByRole("img", { name: "Waiting" })).toBeTruthy();
    expect(screen.getByText("1 of 3 done")).toBeTruthy();
    expect(screen.getByText("Score 90")).toBeTruthy();
  });

  test("a later progress moves a row from running to passed without reordering", () => {
    const run = asking("sidekick_eval_run", evalInput);
    const first = progress(
      [
        { id: "c1", name: "Late refund", state: "running" },
        { id: "c2", name: "Broken item", state: "waiting" },
      ],
      0,
    );
    const second = progress(
      [
        { id: "c1", name: "Late refund", state: "passed", score: 80 },
        { id: "c2", name: "Broken item", state: "running" },
      ],
      1,
    );
    const { rerender } = render(
      <Tree>
        <SidekickOpCard part={run} addToolApprovalResponse={vi.fn()} />
      </Tree>,
    );
    rerender(
      <Tree>
        <SidekickOpCard part={progressPart("sidekick_eval_run", evalInput, first)} addToolApprovalResponse={vi.fn()} streaming />
      </Tree>,
    );
    expect(rowNames()[0]).toContain("Late refund");
    expect(screen.getByRole("img", { name: "Running" })).toBeTruthy();
    rerender(
      <Tree>
        <SidekickOpCard part={progressPart("sidekick_eval_run", evalInput, second)} addToolApprovalResponse={vi.fn()} streaming />
      </Tree>,
    );
    const rows = rowNames();
    expect(rows[0]).toContain("Late refund");
    expect(rows[1]).toContain("Broken item");
    expect(within(screen.getAllByRole("listitem")[0]).getByRole("img", { name: "Passed" })).toBeTruthy();
    expect(within(screen.getAllByRole("listitem")[1]).getByRole("img", { name: "Running" })).toBeTruthy();
    expect(screen.getByText("1 of 2 done")).toBeTruthy();
  });
});

describe("eval run: results", () => {
  test("the summary, and a row opens to the question, the expected answer and the agent's answer", () => {
    render(
      <Intl>
        <EvalRunView output={results() as never} />
      </Intl>,
    );
    expect(screen.getByText("1 of 3 passed · pass mark 70")).toBeTruthy();
    expect(screen.getByText("1 failed")).toBeTruthy();
    expect(screen.getByText("1 could not be run or graded")).toBeTruthy();
    expect(screen.queryByText("It arrives within five days.")).toBeNull();
    const toggle = screen.getByRole("button", { name: /Late refund/ });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByText("Where is my refund?")).toBeTruthy();
    expect(screen.getByText("Within 5 days.")).toBeTruthy();
    expect(screen.getByText("It arrives within five days.")).toBeTruthy();
  });

  test("an error case is the amber warning, not the red cross, and shows its error", () => {
    render(
      <Intl>
        <EvalRunView output={results() as never} />
      </Intl>,
    );
    const errorRow = screen.getAllByRole("listitem")[2];
    const icon = within(errorRow).getByRole("img", { name: "Could not be run or graded" });
    expect(icon.getAttribute("class")).toContain("text-warning");
    expect(within(errorRow).queryByRole("img", { name: "Failed" })).toBeNull();
    expect(screen.getAllByRole("img", { name: "Failed" })).toHaveLength(1);
    expect(screen.getAllByRole("img", { name: "Failed" })[0].getAttribute("class")).toContain("text-destructive");
    fireEvent.click(within(errorRow).getByRole("button"));
    expect(screen.getByText("The judge did not answer.")).toBeTruthy();
  });

  test("a case with no text answer shows its error line and no empty answer block", () => {
    const cases = [
      { id: "c1", name: "Silent", state: "failed", score: 0, question: "Where is my refund?", expected: "Within 5 days.", answer: "", error: "The agent gave no text answer." },
      { id: "c2", name: "Silent too", state: "failed", score: 0, question: "Lost?", expected: "Open a claim.", error: "The agent gave no text answer." },
    ];
    render(
      <Intl>
        <EvalRunView output={results({ total: 2, passed: 0, failed: 2, errored: 0, cases }) as never} />
      </Intl>,
    );
    for (const toggle of screen.getAllByRole("button", { name: /Silent/ })) fireEvent.click(toggle);
    expect(screen.getAllByText("The agent gave no text answer.")).toHaveLength(2);
    expect(screen.queryByText("The agent's answer")).toBeNull();
    expect(screen.queryByText("(empty)")).toBeNull();
  });

  test("a cut text adds the note that the full texts are on the results page; none without", () => {
    const note = "Some texts may have been shortened here. The full texts are on the test set's results page.";
    const { unmount } = render(
      <Intl>
        <EvalRunView output={results() as never} />
      </Intl>,
    );
    expect(screen.queryByText(note)).toBeNull();
    unmount();
    const cut = results();
    cut.cases[1].answer = "Sorry to hear that, we will look…";
    render(
      <Intl>
        <EvalRunView output={cut as never} />
      </Intl>,
    );
    expect(screen.getByText(note)).toBeTruthy();
  });

  test("not started: the notice, and no score", () => {
    render(
      <Intl>
        <EvalRunView
          output={results({
            stoppedEarly: "not_started",
            passed: 0,
            failed: 0,
            errored: 0,
            open: 3,
            cases: [{ id: "c1", name: "Late refund", state: "waiting", question: "q", expected: "e" }],
          }) as never}
        />
      </Intl>,
    );
    expect(screen.getByText(/No worker picked the run up/)).toBeTruthy();
    expect(screen.queryByText(/passed · pass mark/)).toBeNull();
    expect(screen.queryByText(/^Score/)).toBeNull();
  });

  test("time limit: the notice that the run may still finish, with the counts so far", () => {
    render(
      <Intl>
        <EvalRunView output={results({ stoppedEarly: "time_limit", passed: 1, failed: 0, errored: 0, open: 2 }) as never} />
      </Intl>,
    );
    expect(screen.getByText(/stopped waiting/)).toBeTruthy();
    expect(screen.getByText(/may still finish/)).toBeTruthy();
    expect(screen.getByText("2 still open")).toBeTruthy();
  });

  test("in a final result a case still running does not spin, and keeps its label", () => {
    render(
      <Intl>
        <EvalRunView
          output={results({
            stoppedEarly: "time_limit",
            open: 1,
            cases: [{ id: "c1", name: "Late refund", state: "running", question: "q", expected: "e" }],
          }) as never}
        />
      </Intl>,
    );
    const icon = screen.getByRole("img", { name: "Running" });
    expect(icon.getAttribute("class")).not.toContain("animate-spin");
  });

  test("a collapsed row points at no panel; an open one at its panel", () => {
    render(
      <Intl>
        <EvalRunView output={results() as never} />
      </Intl>,
    );
    const toggle = screen.getByRole("button", { name: /Late refund/ });
    expect(toggle.getAttribute("aria-controls")).toBeNull();
    fireEvent.click(toggle);
    const id = toggle.getAttribute("aria-controls");
    expect(id && document.getElementById(id)).toBeTruthy();
  });

  test("the summary sits in a status region, so the end of the run is announced", () => {
    render(
      <Intl>
        <EvalRunView output={results() as never} />
      </Intl>,
    );
    expect(screen.getByRole("status").textContent).toContain("1 of 3 passed · pass mark 70");
  });

  test("the jump button opens the set's results: /evals/<evalSetId>", () => {
    render(
      <Intl>
        <EvalRunView output={results() as never} />
      </Intl>,
    );
    expect(screen.getByRole("link", { name: "Open results" }).getAttribute("href")).toBe("/evals/s1");
  });
});

describe("routine run", () => {
  const routineRun = (state: string, extra: Record<string, unknown> = {}) => ({
    type: "sidekick_routine_run",
    resource: { type: "routine", id: "r1", label: "Weekly digest" },
    state,
    result: `Run ${state}.`,
    ...extra,
  });

  test("progress shows the current state in words", () => {
    render(
      <Intl>
        <RoutineRunView progress={{ type: "sidekick_routine_progress", routineId: "r1", state: "active" }} />
      </Intl>,
    );
    expect(screen.getByText("The routine is running…")).toBeTruthy();
  });

  test.each([
    ["queued", "Waiting for a worker to pick the run up…"],
    ["waiting", "Waiting for a worker to pick the run up…"],
    ["delayed", "Waiting for a worker to pick the run up…"],
    ["active", "The routine is running…"],
    ["waiting_approval", "The routine is waiting for an approval…"],
    ["paused", "The run is paused…"],
    ["completed", "Reading how the run ended…"],
    ["failed", "Reading how the run ended…"],
    ["cancelled", "Reading how the run ended…"],
    ["stuck", "Following the routine's run…"],
  ])("progress %s reads %s", (state, text) => {
    render(
      <Intl>
        <RoutineRunView progress={{ type: "sidekick_routine_progress", routineId: "r1", state }} />
      </Intl>,
    );
    expect(screen.getByText(text)).toBeTruthy();
  });

  test("still running (or not followable): the backend's reason with a neutral notice", () => {
    const reason = 'Routine "Weekly digest" (id r1) was started, but it cannot be followed from here (no job id came back).';
    render(
      <Intl>
        <RoutineRunView output={routineRun("running", { result: reason }) as never} />
      </Intl>,
    );
    expect(screen.getByText(reason)).toBeTruthy();
    const notice = screen.getByText("The run is not finished here.").closest("p")!;
    expect(notice.className).not.toContain("warning");
  });

  test("waiting for an approval: the notice that someone must approve it on the Routines screen", () => {
    render(
      <Intl>
        <RoutineRunView output={routineRun("waiting_approval") as never} />
      </Intl>,
    );
    expect(screen.getByText("“Weekly digest” is waiting for an approval.")).toBeTruthy();
    expect(screen.getByText(/must approve a tool on the Routines screen/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Open routine" }).getAttribute("href")).toBe("/workflows/r1");
  });

  test("failed: shows the error", () => {
    render(
      <Intl>
        <RoutineRunView output={routineRun("failed", { error: "The model refused." }) as never} />
      </Intl>,
    );
    expect(screen.getByText("“Weekly digest” failed.")).toBeTruthy();
    expect(screen.getByText("The model refused.")).toBeTruthy();
    expect(screen.getByRole("status").textContent).toContain("“Weekly digest” failed.");
  });

  test("completed, still running and not started each say so", () => {
    const { rerender } = render(
      <Intl>
        <RoutineRunView output={routineRun("completed") as never} />
      </Intl>,
    );
    expect(screen.getByText("“Weekly digest” finished.")).toBeTruthy();
    rerender(
      <Intl>
        <RoutineRunView output={routineRun("running") as never} />
      </Intl>,
    );
    expect(screen.getByText("“Weekly digest” is still running.")).toBeTruthy();
    expect(screen.getByText("The run is not finished here.")).toBeTruthy();
    expect(screen.queryByText(/stopped waiting/)).toBeNull();
    rerender(
      <Intl>
        <RoutineRunView output={routineRun("not_started") as never} />
      </Intl>,
    );
    expect(screen.getByText("“Weekly digest” has not started.")).toBeTruthy();
  });
});

describe("run parts in the op card", () => {
  test("a run part loaded unfinished (not seen live) is interrupted, with no spinner and a jump button", () => {
    render(
      <Tree>
        <SidekickOpCard
          part={progressPart("sidekick_eval_run", evalInput, progress([{ id: "c1", name: "Late refund", state: "running" }], 0), "old-call")}
          addToolApprovalResponse={vi.fn()}
        />
      </Tree>,
    );
    expect(screen.getByText("Interrupted")).toBeTruthy();
    expect(screen.queryByRole("img", { name: "Running" })).toBeNull();
    expect(screen.getByRole("link", { name: "Open results" }).getAttribute("href")).toBe("/evals/s1");
  });

  test("an approved routine run loaded before it yielded anything is interrupted too", () => {
    render(
      <Tree>
        <SidekickOpCard
          part={{ ...asking("sidekick_routine_run", routineInput, "old-run"), state: "approval-responded", approval: { id: "ap-1", approved: true } } as unknown as DynamicToolUIPart}
          addToolApprovalResponse={vi.fn()}
        />
      </Tree>,
    );
    expect(screen.getByText("Interrupted")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Open routine" }).getAttribute("href")).toBe("/workflows/r1");
  });

  test("a run seen asking keeps running while its message streams, and is interrupted once it stops", () => {
    const working = progressPart("sidekick_eval_run", evalInput, progress([{ id: "c1", name: "Late refund", state: "running" }], 0));
    const { rerender } = render(
      <Tree>
        <SidekickOpCard part={asking("sidekick_eval_run", evalInput)} addToolApprovalResponse={vi.fn()} />
      </Tree>,
    );
    rerender(
      <Tree>
        <SidekickOpCard part={working} addToolApprovalResponse={vi.fn()} streaming />
      </Tree>,
    );
    expect(screen.getByRole("img", { name: "Running" })).toBeTruthy();
    expect(screen.queryByText("Interrupted")).toBeNull();
    // Stop pressed, or the connection dropped: the same part, no longer streaming.
    rerender(
      <Tree>
        <SidekickOpCard part={working} addToolApprovalResponse={vi.fn()} streaming={false} />
      </Tree>,
    );
    expect(screen.getByText("Interrupted")).toBeTruthy();
    expect(screen.queryByRole("img", { name: "Running" })).toBeNull();
  });

  test("an approved run the chat has not sent yet (not streaming) is not interrupted", () => {
    const { rerender } = render(
      <Tree>
        <SidekickOpCard part={asking("sidekick_routine_run", routineInput)} addToolApprovalResponse={vi.fn()} />
      </Tree>,
    );
    rerender(
      <Tree>
        <SidekickOpCard
          part={{ ...asking("sidekick_routine_run", routineInput), state: "approval-responded", approval: { id: "ap-1", approved: true } } as unknown as DynamicToolUIPart}
          addToolApprovalResponse={vi.fn()}
        />
      </Tree>,
    );
    expect(screen.queryByText("Interrupted")).toBeNull();
    expect(screen.getByText("Running the routine…")).toBeTruthy();
  });

  test("a live call whose first render has its input complete while streaming is not interrupted", () => {
    render(
      <Tree>
        <SidekickOpCard
          part={{ ...asking("sidekick_eval_run", evalInput, "fresh"), state: "input-available", approval: undefined } as unknown as DynamicToolUIPart}
          addToolApprovalResponse={vi.fn()}
          streaming
        />
      </Tree>,
    );
    expect(screen.queryByText("Interrupted")).toBeNull();
    expect(screen.getByText("Running the tests…")).toBeTruthy();
  });

  test("a run seen asking, then working, shows its progress, then announces its result once", () => {
    const onChange = vi.fn();
    const steps = [
      asking("sidekick_routine_run", routineInput),
      progressPart("sidekick_routine_run", routineInput, { type: "sidekick_routine_progress", routineId: "r1", state: "waiting" }),
      progressPart("sidekick_routine_run", routineInput, { type: "sidekick_routine_progress", routineId: "r1", state: "active" }),
      finalPart("sidekick_routine_run", routineInput, {
        type: "sidekick_routine_run",
        resource: { type: "routine", id: "r1", label: "Weekly digest" },
        state: "completed",
        result: "Done.",
      }),
    ];
    const { rerender } = render(
      <Tree>
        <ChangeProbe onChange={onChange} />
        <SidekickOpCard part={steps[0]} addToolApprovalResponse={vi.fn()} />
      </Tree>,
    );
    for (const step of steps.slice(1)) {
      rerender(
        <Tree>
          <ChangeProbe onChange={onChange} />
          <SidekickOpCard part={step} addToolApprovalResponse={vi.fn()} streaming={step !== steps[3]} />
        </Tree>,
      );
      if (step === steps[2]) expect(screen.getByText("The routine is running…")).toBeTruthy();
    }
    rerender(
      <Tree>
        <ChangeProbe onChange={onChange} />
        <SidekickOpCard part={{ ...steps[3] } as DynamicToolUIPart} addToolApprovalResponse={vi.fn()} />
      </Tree>,
    );
    expect(screen.getByText("“Weekly digest” finished.")).toBeTruthy();
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith({ type: "routine", id: "r1", label: "Weekly digest" });
  });

  test("final eval results seen live announce the eval run once; loaded from history they do not", () => {
    const onChange = vi.fn();
    const { rerender } = render(
      <Tree>
        <ChangeProbe onChange={onChange} />
        <SidekickOpCard part={asking("sidekick_eval_run", evalInput)} addToolApprovalResponse={vi.fn()} />
      </Tree>,
    );
    rerender(
      <Tree>
        <ChangeProbe onChange={onChange} />
        <SidekickOpCard part={progressPart("sidekick_eval_run", evalInput, progress([{ id: "c1", name: "Late refund", state: "running" }], 0))} addToolApprovalResponse={vi.fn()} streaming />
      </Tree>,
    );
    rerender(
      <Tree>
        <ChangeProbe onChange={onChange} />
        <SidekickOpCard part={finalPart("sidekick_eval_run", evalInput, results())} addToolApprovalResponse={vi.fn()} />
      </Tree>,
    );
    rerender(
      <Tree>
        <ChangeProbe onChange={onChange} />
        <SidekickOpCard part={finalPart("sidekick_eval_run", evalInput, results(), "history-call")} addToolApprovalResponse={vi.fn()} />
      </Tree>,
    );
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith({ type: "eval_run", id: "e1", label: "Refunds on Support", evalSetId: "s1" });
  });
});
