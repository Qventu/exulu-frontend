// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { DynamicToolUIPart } from "ai";
import { NextIntlClientProvider } from "next-intl";
import * as React from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/workflows",
}));

const lookups = vi.hoisted(() => ({ loading: false }));

vi.mock("@apollo/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@apollo/client")>();
  return {
    ...actual,
    useQuery: vi.fn((_query: unknown, options?: { skip?: boolean; variables?: { id?: string } }) => {
      if (options?.skip) return { data: undefined, loading: false };
      if (lookups.loading) return { data: undefined, loading: true };
      const id = options?.variables?.id;
      return {
        data: {
          agentById: id === "a1" ? { id: "a1", name: "Support" } : null,
          eval_setById: id === "s1" ? { id: "s1", name: "Refunds" } : null,
          workflow_templateById: id === "r1" ? { id: "r1", name: "Weekly digest" } : null,
        },
        loading: false,
      };
    }),
  };
});

import { UserContext } from "@/app/(application)/authenticated";
import { ConfigContext, type ConfigContextType } from "@/components/shell/config-context";
import { SidekickProvider, useSidekick } from "@/components/sidekick/sidekick-provider";
import { resetChangeTracking } from "@/lib/sidekick/change-tracking";
import en from "@/messages/en.json";

import { SidekickOpCard } from "./sidekick-op-card";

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

const part = (type: string, input: Record<string, unknown>, extra: Record<string, unknown> = {}) =>
  ({
    type: `tool-${type}`,
    toolCallId: "call-1",
    state: "approval-requested",
    input,
    approval: { id: "ap-1" },
    ...extra,
  }) as unknown as DynamicToolUIPart;

const routineSave = part("sidekick_routine_save", { name: "Weekly digest", agentId: "a1", steps: ["Summarise the week"] });

beforeEach(() => {
  resetChangeTracking();
  lookups.loading = false;
});
afterEach(cleanup);

describe("SidekickOpCard: approval", () => {
  test("has Allow and Deny, and no “Allow for this chat”", () => {
    const respond = vi.fn();
    render(
      <Tree>
        <SidekickOpCard part={routineSave} addToolApprovalResponse={respond} />
      </Tree>,
    );
    expect(screen.getByText("Create the routine “Weekly digest”?")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Allow for this chat" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Allow" }));
    expect(respond).toHaveBeenCalledWith({ id: "ap-1", approved: true });
    fireEvent.click(screen.getByRole("button", { name: "Deny" }));
    expect(respond).toHaveBeenCalledWith({ id: "ap-1", approved: false });
  });

  test("names resolve through the lookups; raw ids show while they load, and Allow does not wait", () => {
    const run = part("sidekick_eval_run", { evalSetId: "s1", agentId: "a1" });
    const { rerender } = render(
      <Tree>
        <SidekickOpCard part={run} addToolApprovalResponse={vi.fn()} />
      </Tree>,
    );
    expect(screen.getByText("Run the tests in “Refunds” on “Support”?")).toBeTruthy();
    lookups.loading = true;
    rerender(
      <Tree>
        <SidekickOpCard part={{ ...run, toolCallId: "call-2" } as DynamicToolUIPart} addToolApprovalResponse={vi.fn()} />
      </Tree>,
    );
    expect(screen.getByText("Run the tests in “s1” on “a1”?")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Allow" }) as HTMLButtonElement).disabled).toBe(false);
  });

  test("a test run shows its warnings", () => {
    render(
      <Tree>
        <SidekickOpCard part={part("sidekick_eval_run", { evalSetId: "s1", agentId: "a1" })} addToolApprovalResponse={vi.fn()} />
      </Tree>,
    );
    expect(screen.getByText("The judge is the agent's own model.")).toBeTruthy();
    expect(screen.getByText("During the run the agent may use all its tools without asking anyone.")).toBeTruthy();
  });
});

describe("SidekickOpCard: results", () => {
  const changed = {
    type: "sidekick_changed",
    action: "created",
    resource: { type: "routine", id: "r9", label: "Weekly digest" },
    changed: ["name", "steps"],
    result: 'Created routine "Weekly digest".',
  };

  test("a saved routine links to its page", () => {
    render(
      <Tree>
        <SidekickOpCard
          part={{ ...routineSave, state: "output-available", approval: { id: "ap-1", approved: true }, output: changed } as unknown as DynamicToolUIPart}
          addToolApprovalResponse={vi.fn()}
        />
      </Tree>,
    );
    expect(screen.getByText("Created “Weekly digest”")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Open routine" }).getAttribute("href")).toBe("/workflows/r9");
  });

  test("a change seen running announces once; one loaded finished does not", () => {
    const onChange = vi.fn();
    const running = { ...routineSave, state: "input-available", approval: { id: "ap-1", approved: true } } as unknown as DynamicToolUIPart;
    const done = { ...running, state: "output-available", output: changed } as unknown as DynamicToolUIPart;
    const { rerender } = render(
      <Tree>
        <ChangeProbe onChange={onChange} />
        <SidekickOpCard part={running} addToolApprovalResponse={vi.fn()} />
      </Tree>,
    );
    rerender(
      <Tree>
        <ChangeProbe onChange={onChange} />
        <SidekickOpCard part={done} addToolApprovalResponse={vi.fn()} />
      </Tree>,
    );
    rerender(
      <Tree>
        <ChangeProbe onChange={onChange} />
        <SidekickOpCard part={{ ...done } as DynamicToolUIPart} addToolApprovalResponse={vi.fn()} />
      </Tree>,
    );
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith({ type: "routine", id: "r9", label: "Weekly digest" });
  });

  test("a schedule read renders a compact result without approval buttons", () => {
    render(
      <Tree>
        <SidekickOpCard
          part={part(
            "sidekick_routine_schedule",
            { routineId: "r1" },
            {
              state: "output-available",
              approval: undefined,
              output: {
                type: "sidekick_schedule",
                action: "read",
                resource: { type: "routine", id: "r1", label: "Weekly digest" },
                schedule: "0 9 * * 1-5",
                next: "2026-12-18T09:00:00.000Z",
                timezone: "Europe/Berlin",
                result: "Runs at 0 9 * * 1-5.",
              },
            },
          )}
          addToolApprovalResponse={vi.fn()}
        />
      </Tree>,
    );
    expect(screen.getByText("0 9 * * 1-5")).toBeTruthy();
    expect(screen.getByText(/Europe\/Berlin/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Allow" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Deny" })).toBeNull();
  });

  test("a schedule read while it works says it reads, without approval buttons", () => {
    render(
      <Tree>
        <SidekickOpCard
          part={part("sidekick_routine_schedule", { routineId: "r1" }, { state: "input-available", approval: undefined })}
          addToolApprovalResponse={vi.fn()}
        />
      </Tree>,
    );
    expect(screen.getByText("Reading the schedule…")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Allow" })).toBeNull();
  });

  test("no access: the localised lead, then the backend's text", () => {
    render(
      <Tree>
        <SidekickOpCard
          part={{ ...routineSave, state: "output-available", output: { type: "sidekick_no_access", result: "You cannot edit this routine." } } as unknown as DynamicToolUIPart}
          addToolApprovalResponse={vi.fn()}
        />
      </Tree>,
    );
    expect(screen.getByText("Not done: you don't have access to this.")).toBeTruthy();
    expect(screen.getByText("You cannot edit this routine.")).toBeTruthy();
  });

  test("a run working shows its working state; its result shows the text and a jump button", () => {
    const run = part("sidekick_eval_run", { evalSetId: "s1", agentId: "a1" }, { approval: { id: "ap-1", approved: true } });
    const { rerender } = render(
      <Tree>
        <SidekickOpCard
          part={{ ...run, state: "output-available", preliminary: true, output: { type: "sidekick_eval_progress", evalRunId: "e1", evalSetId: "s1", total: 2, done: 0, cases: [] } } as unknown as DynamicToolUIPart}
          addToolApprovalResponse={vi.fn()}
        />
      </Tree>,
    );
    expect(screen.getByText("Running the tests…")).toBeTruthy();
    rerender(
      <Tree>
        <SidekickOpCard
          part={{
            ...run,
            state: "output-available",
            output: {
              type: "sidekick_eval_results",
              resource: { type: "eval_run", id: "e1", label: "Refunds on Support", evalSetId: "s1" },
              passThreshold: 70,
              total: 2,
              passed: 2,
              failed: 0,
              errored: 0,
              open: 0,
              cases: [],
              result: "2 of 2 cases passed.",
            },
          } as unknown as DynamicToolUIPart}
          addToolApprovalResponse={vi.fn()}
        />
      </Tree>,
    );
    expect(screen.getByText("2 of 2 cases passed.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Open test results" }).getAttribute("href")).toBe("/evals/s1");
  });
});
