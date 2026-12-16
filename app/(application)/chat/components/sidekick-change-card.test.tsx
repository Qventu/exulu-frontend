// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { DynamicToolUIPart } from "ai";
import { NextIntlClientProvider } from "next-intl";
import * as React from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/agents/edit/a1",
}));

const CURRENT_AGENT = {
  id: "a1",
  name: "Support",
  instructions: "Answer politely.",
  welcomemessage: "",
  rights_mode: "private",
  RBAC: { users: [], roles: [] },
};

vi.mock("@apollo/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@apollo/client")>();
  return {
    ...actual,
    useQuery: vi.fn((_query: unknown, options?: { skip?: boolean; variables?: { id?: string } }) => {
      if (options?.skip) return { data: undefined, loading: false };
      if (options?.variables?.id === "slow") return { data: undefined, loading: true };
      if (options?.variables?.id) return { data: { agentById: CURRENT_AGENT }, loading: false };
      return { data: undefined, loading: false };
    }),
  };
});

import { ConfigContext, type ConfigContextType } from "@/components/shell/config-context";
import {
  SidekickProvider,
  useSidekick,
  useSidekickDirty,
} from "@/components/sidekick/sidekick-provider";
import { resetChangeTracking } from "@/lib/sidekick/change-tracking";
import en from "@/messages/en.json";

import { SidekickChangeCard } from "./sidekick-change-card";

const CONFIG = {
  backend: "http://backend",
  sidekick: { enabled: true, recommendedModel: null, agentId: "sk-agent" },
} as unknown as ConfigContextType;
const ADMIN = { id: 1, super_admin: true, role: { name: "admin", agents: "write" } };

function DirtyEditor({ save, discard }: { save: () => void; discard: () => void }) {
  useSidekickDirty({ type: "agent", id: "a1" }, true, { save, discard });
  return null;
}

function ChangeProbe({ onChange }: { onChange: (ref: { type: string; id: string }) => void }) {
  const { onChanged } = useSidekick();
  React.useEffect(() => onChanged(onChange), [onChanged, onChange]);
  return null;
}

function Tree({ children }: { children: React.ReactNode }) {
  return (
    <NextIntlClientProvider locale="en" messages={en}>
      <ConfigContext.Provider value={CONFIG}>
        <SidekickProvider user={ADMIN}>{children}</SidekickProvider>
      </ConfigContext.Provider>
    </NextIntlClientProvider>
  );
}

const updatePart = (
  changes: Record<string, unknown>,
  extra: Partial<DynamicToolUIPart> & Record<string, unknown> = {},
) =>
  ({
    type: "tool-sidekick_agent_update",
    toolCallId: "call-1",
    state: "approval-requested",
    input: { agentId: "a1", changes },
    approval: { id: "ap-1" },
    ...extra,
  }) as unknown as DynamicToolUIPart;

const changedOutput = {
  type: "sidekick_changed",
  action: "updated",
  resource: { type: "agent", id: "a1", label: "Support" },
  changed: ["instructions"],
  result: 'Updated agent "Support": instructions.',
};

beforeEach(resetChangeTracking);
afterEach(cleanup);

describe("SidekickChangeCard: awaiting approval", () => {
  test("lists an instructions change with the text before and after", () => {
    render(
      <Tree>
        <SidekickChangeCard
          part={updatePart({ instructions: "Answer in German." })}
          addToolApprovalResponse={vi.fn()}
          onApproveForChat={vi.fn()}
        />
      </Tree>,
    );
    expect(screen.getByText("Change “Support”?")).toBeTruthy();
    expect(screen.getByText("Custom instructions")).toBeTruthy();
    expect(screen.getByText("Answer politely.")).toBeTruthy();
    expect(screen.getByText("Answer in German.")).toBeTruthy();
  });

  test("a rename is titled by the current name, and “this agent” while it loads", () => {
    const { unmount } = render(
      <Tree>
        <SidekickChangeCard part={updatePart({ name: "Helpdesk" })} addToolApprovalResponse={vi.fn()} onApproveForChat={vi.fn()} />
      </Tree>,
    );
    expect(screen.getByText("Change “Support”?")).toBeTruthy();
    unmount();
    render(
      <Tree>
        <SidekickChangeCard
          part={updatePart({ name: "Helpdesk" }, { input: { agentId: "slow", changes: { name: "Helpdesk" } } })}
          addToolApprovalResponse={vi.fn()}
          onApproveForChat={vi.fn()}
        />
      </Tree>,
    );
    expect(screen.getByText("Change “this agent”?")).toBeTruthy();
    expect(screen.queryByText("Change “Helpdesk”?")).toBeNull();
  });

  test("“Allow for this chat” stores both keys and approves", () => {
    const approve = vi.fn();
    const forChat = vi.fn();
    render(
      <Tree>
        <SidekickChangeCard
          part={updatePart({ instructions: "Answer in German." })}
          addToolApprovalResponse={approve}
          onApproveForChat={forChat}
        />
      </Tree>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Allow for this chat" }));
    expect(forChat.mock.calls.map(([key]) => key)).toEqual([
      "tool-sidekick_agent_update",
      "tool-sidekick_agent_update:a1",
    ]);
    expect(approve).toHaveBeenCalledWith({ id: "ap-1", approved: true });
  });

  test("an access change is not offered for the whole chat", () => {
    render(
      <Tree>
        <SidekickChangeCard
          part={updatePart({ access: { rights_mode: "public" } })}
          addToolApprovalResponse={vi.fn()}
          onApproveForChat={vi.fn()}
        />
      </Tree>,
    );
    expect(screen.getByRole("button", { name: "Allow once" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Allow for this chat" })).toBeNull();
    expect(screen.getByText("Public — anyone in your workspace.")).toBeTruthy();
  });

  test("a guest access change is not offered for the whole chat either", () => {
    render(
      <Tree>
        <SidekickChangeCard
          part={updatePart({ guest_access: { enabled: true, mode: "email" } })}
          addToolApprovalResponse={vi.fn()}
          onApproveForChat={vi.fn()}
        />
      </Tree>,
    );
    expect(screen.queryByRole("button", { name: "Allow for this chat" })).toBeNull();
    expect(screen.getByText(/Login/)).toBeTruthy();
  });

  test("creating an agent is never offered for the whole chat", () => {
    render(
      <Tree>
        <SidekickChangeCard
          part={
            {
              type: "tool-sidekick_agent_create",
              toolCallId: "call-2",
              state: "approval-requested",
              input: { changes: { name: "Onboarding" } },
              approval: { id: "ap-2" },
            } as unknown as DynamicToolUIPart
          }
          addToolApprovalResponse={vi.fn()}
          onApproveForChat={vi.fn()}
        />
      </Tree>,
    );
    expect(screen.getByText("Create the agent “Onboarding”?")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Allow for this chat" })).toBeNull();
  });

  test("with unsaved edits on the target, Allow stays disabled and Save acts on the editor", () => {
    const save = vi.fn();
    const discard = vi.fn();
    render(
      <Tree>
        <DirtyEditor save={save} discard={discard} />
        <SidekickChangeCard
          part={updatePart({ instructions: "Answer in German." })}
          addToolApprovalResponse={vi.fn()}
          onApproveForChat={vi.fn()}
        />
      </Tree>,
    );
    expect(screen.getByText("You have unsaved changes on this agent")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Allow once" }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "Allow for this chat" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(save).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Discard" }));
    expect(discard).toHaveBeenCalledTimes(1);
  });
});

describe("SidekickChangeCard: outcomes", () => {
  test("a change links to the agent and is announced exactly once across re-renders", () => {
    const onChange = vi.fn();
    const card = (part: DynamicToolUIPart) => (
      <Tree>
        <ChangeProbe onChange={onChange} />
        <SidekickChangeCard part={part} addToolApprovalResponse={vi.fn()} onApproveForChat={vi.fn()} />
      </Tree>
    );
    const { rerender } = render(card(updatePart({ instructions: "x" })));
    rerender(card(updatePart({ instructions: "x" }, { state: "approval-responded", approval: { id: "ap-1", approved: true } })));
    const done = updatePart({ instructions: "x" }, { state: "output-available", output: changedOutput });
    act(() => rerender(card(done)));
    act(() => rerender(card({ ...done } as DynamicToolUIPart)));
    act(() => rerender(card({ ...done } as DynamicToolUIPart)));

    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith({ type: "agent", id: "a1", label: "Support" });
    expect(screen.getByRole("link", { name: "Open agent" }).getAttribute("href")).toBe("/agents/edit/a1");
  });

  test("a change loaded from history is not announced again", () => {
    const onChange = vi.fn();
    render(
      <Tree>
        <ChangeProbe onChange={onChange} />
        <SidekickChangeCard
          part={updatePart({ instructions: "x" }, { toolCallId: "old", state: "output-available", output: changedOutput })}
          addToolApprovalResponse={vi.fn()}
          onApproveForChat={vi.fn()}
        />
      </Tree>,
    );
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole("link", { name: "Open agent" })).toBeTruthy();
  });

  test("a change blocked by unsaved edits shows its result", () => {
    render(
      <Tree>
        <SidekickChangeCard
          part={updatePart(
            { instructions: "x" },
            {
              state: "output-available",
              output: {
                type: "sidekick_blocked_unsaved",
                resource: { type: "agent", id: "a1" },
                result: "This agent has unsaved edits on screen.",
              },
            },
          )}
          addToolApprovalResponse={vi.fn()}
          onApproveForChat={vi.fn()}
        />
      </Tree>,
    );
    expect(screen.getByText("This agent has unsaved edits on screen.")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Open agent" })).toBeNull();
  });
});
