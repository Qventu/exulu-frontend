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

const lookups = vi.hoisted(() => ({
  loading: false,
  triggersLoading: false,
  triggersFail: false,
  settings: "off" as "on" | "off" | "loading" | "failed",
  refetch: vi.fn(() => Promise.resolve()),
}));

vi.mock("@apollo/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@apollo/client")>();
  return {
    ...actual,
    useQuery: vi.fn((_query: unknown, options?: { skip?: boolean; variables?: { id?: string; workflow?: string; filters?: unknown } }) => {
      if (options?.skip) return { data: undefined, loading: false };
      if ((_query as { definitions?: Array<{ name?: { value?: string } }> })?.definitions?.[0]?.name?.value === "SidekickRoutineSettings") {
        // The Sidekick-only read of the routine's automatic approval and queue.
        if (lookups.settings === "loading") return { data: undefined, loading: true, refetch: lookups.refetch };
        if (lookups.settings === "failed") return { data: undefined, loading: false, error: new Error("lookup failed"), refetch: lookups.refetch };
        return {
          data: { workflow_templateById: { id: options?.variables?.id, queue: "default", auto_approve_tools: lookups.settings === "on" } },
          loading: false,
          refetch: lookups.refetch,
        };
      }
      if (lookups.loading) return { data: undefined, loading: true };
      if (options?.variables?.workflow) {
        if (lookups.triggersLoading) return { data: undefined, loading: true };
        if (lookups.triggersFail) return { data: undefined, loading: false, error: new Error("lookup failed") };
        // The routine's triggers (r1 has an e-mail trigger, r2 none).
        const rows =
          options.variables.workflow === "r1"
            ? [{ id: "t1", type: "email", config: { allowed_senders: ["boss@x.com"] } }]
            : [];
        return { data: { workflowTriggers: rows }, loading: false };
      }
      if (options?.variables?.filters) {
        return {
          data: {
            test_casesPagination: {
              pageInfo: { itemCount: 3 },
              items: [
                { id: "c1", name: "Late refund" },
                { id: "c2", name: "Broken item" },
                { id: "c3", name: "Lost parcel" },
              ],
            },
          },
          loading: false,
        };
      }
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
  lookups.triggersLoading = false;
  lookups.triggersFail = false;
  lookups.settings = "off";
  lookups.refetch.mockClear();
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
    expect(screen.getByText(/The agent's own model grades its answers/)).toBeTruthy();
    expect(screen.getByText(/including tools that send or change things/)).toBeTruthy();
    expect(screen.getByText("All 3 cases in the set")).toBeTruthy();
  });

  test("a test run names its selected cases from the set", () => {
    render(
      <Tree>
        <SidekickOpCard part={part("sidekick_eval_run", { evalSetId: "s1", agentId: "a1", caseIds: ["c2", "c9"] })} addToolApprovalResponse={vi.fn()} />
      </Tree>,
    );
    expect(screen.getByText("2 selected cases: Broken item, c9")).toBeTruthy();
  });

  test("an e-mail trigger without senders shows the routine's current senders", () => {
    render(
      <Tree>
        <SidekickOpCard part={part("sidekick_routine_email_trigger", { routineId: "r1", enabled: true })} addToolApprovalResponse={vi.fn()} />
      </Tree>,
    );
    expect(screen.getByText("boss@x.com")).toBeTruthy();
    expect(screen.queryByText(/can start this routine/)).toBeNull();
  });

  test("switching on a new e-mail trigger without senders warns that anyone may send", () => {
    render(
      <Tree>
        <SidekickOpCard part={part("sidekick_routine_email_trigger", { routineId: "r2", enabled: true })} addToolApprovalResponse={vi.fn()} />
      </Tree>,
    );
    expect(screen.getByText("Anyone (this trigger is new)")).toBeTruthy();
    expect(screen.getByText("Anyone who knows the trigger's address can start this routine.")).toBeTruthy();
  });

  test("an e-mail trigger without senders: Allow waits while the trigger lookup loads", () => {
    lookups.triggersLoading = true;
    const respond = vi.fn();
    render(
      <Tree>
        <SidekickOpCard part={part("sidekick_routine_email_trigger", { routineId: "r1", enabled: true })} addToolApprovalResponse={respond} />
      </Tree>,
    );
    const allow = screen.getByRole("button", { name: "Allow" }) as HTMLButtonElement;
    expect(allow.disabled).toBe(true);
    fireEvent.click(allow);
    expect(respond).not.toHaveBeenCalled();
    expect((screen.getByRole("button", { name: "Deny" }) as HTMLButtonElement).disabled).toBe(false);
  });

  test("an e-mail trigger without senders: Allow stays enabled when the trigger lookup failed", () => {
    lookups.triggersFail = true;
    const respond = vi.fn();
    render(
      <Tree>
        <SidekickOpCard part={part("sidekick_routine_email_trigger", { routineId: "r1", enabled: true })} addToolApprovalResponse={respond} />
      </Tree>,
    );
    expect(screen.getByText("The current senders couldn't be loaded.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Allow" }));
    expect(respond).toHaveBeenCalledWith({ id: "ap-1", approved: true });
  });

  describe("a call that starts runs shows the routine's automatic approval, and Allow waits for it", () => {
    const starters = [
      ["sidekick_routine_run", { routineId: "r1" }],
      ["sidekick_routine_schedule", { routineId: "r1", cron: "0 9 * * 1-5" }],
      ["sidekick_routine_email_trigger", { routineId: "r1", enabled: true }],
    ] as const;
    const allow = () => screen.getByRole("button", { name: "Allow" }) as HTMLButtonElement;

    test.each(starters)("%s: off says a run stops at the first tool that asks", (tool, input) => {
      render(
        <Tree>
          <SidekickOpCard part={part(tool, input)} addToolApprovalResponse={vi.fn()} />
        </Tree>,
      );
      expect(screen.getByText("No: a run stops and waits at the first tool that asks for approval.")).toBeTruthy();
      expect(allow().disabled).toBe(false);
    });

    test.each(starters)("%s: on shows the warning", (tool, input) => {
      lookups.settings = "on";
      render(
        <Tree>
          <SidekickOpCard part={part(tool, input)} addToolApprovalResponse={vi.fn()} />
        </Tree>,
      );
      expect(screen.getByText("Yes: during a run the agent uses its tools without asking anyone.")).toBeTruthy();
      expect(screen.getByText(/may use every tool without asking anyone, on every run, including scheduled and e-mail-triggered runs/)).toBeTruthy();
    });

    test.each(starters)("%s: Allow waits while the setting loads", (tool, input) => {
      lookups.settings = "loading";
      const respond = vi.fn();
      render(
        <Tree>
          <SidekickOpCard part={part(tool, input)} addToolApprovalResponse={respond} />
        </Tree>,
      );
      expect(allow().disabled).toBe(true);
      fireEvent.click(allow());
      expect(respond).not.toHaveBeenCalled();
    });

    test.each(starters)("%s: a failed read says so, offers a retry, and keeps Allow disabled; Deny works", (tool, input) => {
      lookups.settings = "failed";
      const respond = vi.fn();
      render(
        <Tree>
          <SidekickOpCard part={part(tool, input)} addToolApprovalResponse={respond} />
        </Tree>,
      );
      expect(screen.getByRole("alert").textContent).toContain("Couldn't load whether this routine approves tools automatically");
      expect(allow().disabled).toBe(true);
      fireEvent.click(screen.getByRole("button", { name: "Try again" }));
      expect(lookups.refetch).toHaveBeenCalled();
      fireEvent.click(screen.getByRole("button", { name: "Deny" }));
      expect(respond).toHaveBeenCalledWith({ id: "ap-1", approved: false });
    });

    test("saving a routine does not wait for the setting", () => {
      lookups.settings = "loading";
      render(
        <Tree>
          <SidekickOpCard part={part("sidekick_routine_save", { routineId: "r1", name: "Weekly digest", agentId: "a1" })} addToolApprovalResponse={vi.fn()} />
        </Tree>,
      );
      expect(allow().disabled).toBe(false);
    });
  });

  test("switching off the trigger of a routine without one says nothing will change, and shows no senders", () => {
    render(
      <Tree>
        <SidekickOpCard part={part("sidekick_routine_email_trigger", { routineId: "r2", enabled: false, allowedSenders: ["a@x.com"] })} addToolApprovalResponse={vi.fn()} />
      </Tree>,
    );
    expect(screen.getByText("This routine has no e-mail trigger, so nothing will change. The senders given are not saved.")).toBeTruthy();
    expect(screen.queryByText("a@x.com")).toBeNull();
    expect(screen.queryByText(/this trigger is new/)).toBeNull();
  });

  test("a schedule read that arrives asking for approval still offers Allow and Deny", () => {
    const respond = vi.fn();
    render(
      <Tree>
        <SidekickOpCard part={part("sidekick_routine_schedule", { routineId: "r1" })} addToolApprovalResponse={respond} />
      </Tree>,
    );
    expect(screen.getByText("Read the schedule of “Weekly digest”")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Allow" }));
    expect(respond).toHaveBeenCalledWith({ id: "ap-1", approved: true });
    expect(screen.getByRole("button", { name: "Deny" })).toBeTruthy();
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

  test("a result that changed nothing is neutral, gives the backend's reason, and is not announced", () => {
    const onChange = vi.fn();
    const trigger = part("sidekick_routine_email_trigger", { routineId: "r2", enabled: false });
    const running = { ...trigger, state: "input-available", approval: { id: "ap-1", approved: true } } as unknown as DynamicToolUIPart;
    const reason = 'Routine "Digest" has no e-mail trigger, so e-mails cannot start it; nothing was changed.';
    const done = {
      ...running,
      state: "output-available",
      output: { type: "sidekick_changed", action: "updated", resource: { type: "routine", id: "r2", label: "Digest" }, changed: [], result: reason },
    } as unknown as DynamicToolUIPart;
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
    expect(screen.getByText("Nothing was changed")).toBeTruthy();
    expect(screen.getByText(reason)).toBeTruthy();
    expect(screen.queryByText(/already had these values/)).toBeNull();
    expect(document.querySelector(".text-success")).toBeNull();
    expect(onChange).not.toHaveBeenCalled();
  });

  const scheduleResult = (action: string, result: string, schedule: string | null = null) =>
    part(
      "sidekick_routine_schedule",
      { routineId: "r1", ...(action === "removed" ? { remove: true } : { cron: "0 9 * * 1-5" }) },
      {
        state: "output-available",
        approval: { id: "ap-1", approved: true },
        output: { type: "sidekick_schedule", action, resource: { type: "routine", id: "r1", label: "Weekly digest" }, schedule, next: null, timezone: "Europe/Berlin", result },
      },
    );

  test("a set schedule shows the backend's text", () => {
    const result = 'Routine "Weekly digest" now runs on the schedule "0 9 * * 1-5". Each run starts as you (a@x.com), the user who approved this.';
    render(
      <Tree>
        <SidekickOpCard part={scheduleResult("set", result, "0 9 * * 1-5")} addToolApprovalResponse={vi.fn()} />
      </Tree>,
    );
    expect(screen.getByText("Schedule set for “Weekly digest”")).toBeTruthy();
    expect(screen.getByText(result)).toBeTruthy();
  });

  test("removing a schedule that did not exist is neutral, not a success", () => {
    const result = 'Routine "Weekly digest" had no schedule; nothing was removed.';
    render(
      <Tree>
        <SidekickOpCard part={scheduleResult("removed", result)} addToolApprovalResponse={vi.fn()} />
      </Tree>,
    );
    expect(screen.getByText("“Weekly digest” had no schedule. Nothing was removed.")).toBeTruthy();
    expect(screen.queryByText("Schedule removed from “Weekly digest”")).toBeNull();
    expect(screen.getByText(result)).toBeTruthy();
    expect(document.querySelector(".text-success")).toBeNull();
  });

  test("removing a schedule that existed says so, with a success tick", () => {
    render(
      <Tree>
        <SidekickOpCard
          part={scheduleResult("removed", 'The schedule of routine "Weekly digest" was removed; it no longer runs on its own.')}
          addToolApprovalResponse={vi.fn()}
        />
      </Tree>,
    );
    expect(screen.getByText("Schedule removed from “Weekly digest”")).toBeTruthy();
    expect(document.querySelector(".text-success")).toBeTruthy();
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

  test("a run working shows its working state; its result shows the summary and a jump button", () => {
    const run = part("sidekick_eval_run", { evalSetId: "s1", agentId: "a1" }, { approval: { id: "ap-1", approved: true } });
    const { rerender } = render(
      <Tree>
        <SidekickOpCard part={{ ...run, state: "approval-requested", approval: { id: "ap-1" } } as DynamicToolUIPart} addToolApprovalResponse={vi.fn()} />
      </Tree>,
    );
    rerender(
      <Tree>
        <SidekickOpCard
          part={{ ...run, state: "output-available", preliminary: true, output: { type: "sidekick_eval_progress", evalRunId: "e1", evalSetId: "s1", total: 2, done: 0, cases: [] } } as unknown as DynamicToolUIPart}
          addToolApprovalResponse={vi.fn()}
          streaming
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
    expect(screen.getByText("2 of 2 passed · pass mark 70")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Open results" }).getAttribute("href")).toBe("/evals/s1");
  });
});

describe("SidekickOpCard: the Sidekick's settings", () => {
  const settingsSet = part("sidekick_settings_set", {
    web_search: { provider: "tavily", variable: "sidekick_web_search_key" },
    recommended_model: null,
  });

  test("asks with Allow and Deny, no “Allow for this chat”, and says what changes", () => {
    const respond = vi.fn();
    render(
      <Tree>
        <SidekickOpCard part={settingsSet} addToolApprovalResponse={respond} />
      </Tree>,
    );
    expect(screen.getByText("Change the Sidekick's settings")).toBeTruthy();
    expect(screen.getByText("Tavily, key sidekick_web_search_key")).toBeTruthy();
    expect(screen.getByText("back to the instance default")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Allow for this chat" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Allow" }));
    expect(respond).toHaveBeenCalledWith({ id: "ap-1", approved: true });
    expect(screen.getByRole("button", { name: "Deny" })).toBeTruthy();
  });

  const savedSettings = (changed: string[], result: string) =>
    ({
      ...settingsSet,
      state: "output-available",
      approval: { id: "ap-1", approved: true },
      output: { type: "sidekick_changed", action: "updated", resource: { type: "sidekick_settings", id: "sidekick", label: "Sidekick" }, changed, result },
    }) as unknown as DynamicToolUIPart;
  const RELOAD_HINT = "Applies to new Sidekick chats after a reload.";

  test("a web search only save shows the server's text and no reload hint", () => {
    render(
      <Tree>
        <SidekickOpCard part={savedSettings(["web_search"], "The Sidekick's settings were saved. Web search now uses Brave Search with the key variable \"K\".")} addToolApprovalResponse={vi.fn()} />
      </Tree>,
    );
    expect(screen.getByText("Settings saved")).toBeTruthy();
    expect(screen.getByText(/Web search now uses Brave Search/)).toBeTruthy();
    expect(screen.queryByText(RELOAD_HINT)).toBeNull();
  });

  test("a model save shows the reload hint and the unchecked-model warning", () => {
    render(
      <Tree>
        <SidekickOpCard
          part={savedSettings(["recommended_model"], "The Sidekick's settings were saved. The recommended model is now gpt-x; it applies to new Sidekick chats after a reload. The model could not be checked against a model list on this instance, so check that it works.")}
          addToolApprovalResponse={vi.fn()}
        />
      </Tree>,
    );
    expect(screen.getByText(/could not be checked against a model list/)).toBeTruthy();
    expect(screen.getByText(RELOAD_HINT)).toBeTruthy();
  });

  test("a saved result says so, with the reload hint and no jump button", () => {
    const onChange = vi.fn();
    render(
      <Tree>
        <ChangeProbe onChange={onChange} />
        <SidekickOpCard
          part={
            {
              ...settingsSet,
              state: "output-available",
              approval: { id: "ap-1", approved: true },
              output: {
                type: "sidekick_changed",
                action: "updated",
                resource: { type: "sidekick_settings", id: "sidekick", label: "Sidekick" },
                changed: ["recommended_model"],
                result: "Saved.",
              },
            } as unknown as DynamicToolUIPart
          }
          addToolApprovalResponse={vi.fn()}
        />
      </Tree>,
    );
    expect(screen.getByText("Settings saved")).toBeTruthy();
    expect(screen.getByText("Applies to new Sidekick chats after a reload.")).toBeTruthy();
    expect(screen.queryByRole("link")).toBeNull();
  });

  test("no access shows the localised lead and the backend text", () => {
    render(
      <Tree>
        <SidekickOpCard
          part={
            { ...settingsSet, state: "output-available", approval: { id: "ap-1", approved: true }, output: { type: "sidekick_no_access", result: "Only admins." } } as unknown as DynamicToolUIPart
          }
          addToolApprovalResponse={vi.fn()}
        />
      </Tree>,
    );
    expect(screen.getByText("Only admins.")).toBeTruthy();
    expect(screen.getByText("Not done: you don't have access to this.")).toBeTruthy();
  });
});
