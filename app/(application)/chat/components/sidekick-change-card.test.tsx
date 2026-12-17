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

const agentQuery = vi.hoisted(() => ({ refetch: vi.fn(async () => ({})) }));
const contextsQuery = vi.hoisted(() => ({ failed: false, refetch: vi.fn(async () => ({})) }));

vi.mock("@apollo/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@apollo/client")>();
  return {
    ...actual,
    useQuery: vi.fn((query: { definitions?: Array<{ name?: { value?: string } }> }, options?: { skip?: boolean; variables?: { id?: string } }) => {
      const refetch = agentQuery.refetch;
      if (options?.skip) return { data: undefined, loading: false, refetch };
      if (query?.definitions?.[0]?.name?.value === "EditorContexts") {
        if (contextsQuery.failed) return { data: undefined, loading: false, error: new Error("Failed to fetch"), refetch: contextsQuery.refetch };
        return { data: { contexts: { items: [{ id: "kb-1", name: "Manuals" }] } }, loading: false, refetch: contextsQuery.refetch };
      }
      if (options?.variables?.id === "slow") return { data: undefined, loading: true, refetch };
      if (options?.variables?.id === "broken") return { data: undefined, loading: false, error: new Error("Failed to fetch"), refetch };
      if (options?.variables?.id === "gone") return { data: { agentById: null }, loading: false, refetch };
      if (options?.variables?.id) return { data: { agentById: CURRENT_AGENT }, loading: false, refetch };
      return { data: undefined, loading: false, refetch };
    }),
  };
});

import { UserContext } from "@/app/(application)/authenticated";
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
      <UserContext.Provider value={{ user: ADMIN }}>
        <ConfigContext.Provider value={CONFIG}>
          <SidekickProvider user={ADMIN}>{children}</SidekickProvider>
        </ConfigContext.Provider>
      </UserContext.Provider>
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

beforeEach(() => {
  resetChangeTracking();
  agentQuery.refetch.mockClear();
  contextsQuery.failed = false;
  contextsQuery.refetch.mockClear();
});

const allowOnce = () => screen.getByRole("button", { name: "Allow once" }) as HTMLButtonElement;
const createPart = (changes: Record<string, unknown>, extra: Record<string, unknown> = {}) =>
  ({
    type: "tool-sidekick_agent_create",
    toolCallId: "call-c",
    state: "approval-requested",
    input: { changes },
    approval: { id: "ap-c" },
    ...extra,
  }) as unknown as DynamicToolUIPart;
const withAgent = (agentId: string, changes: Record<string, unknown>) =>
  updatePart(changes, { input: { agentId, changes } });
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

  test("letting the agent write without asking warns, and is not offered for the whole chat", () => {
    render(
      <Tree>
        <SidekickChangeCard
          part={updatePart({ knowledge_editor: { contexts: { "kb-1": { create: true, update: false } }, skip_approval: true } })}
          addToolApprovalResponse={vi.fn()}
          onApproveForChat={vi.fn()}
        />
      </Tree>,
    );
    expect(screen.getByText("Writes to Manuals")).toBeTruthy();
    expect(screen.getByText("Create only")).toBeTruthy();
    expect(screen.getByText("The agent will save to these knowledge bases without asking.")).toBeTruthy();
    expect(screen.getByText("Letting the agent write to knowledge bases is always asked for again.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Allow once" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Allow for this chat" })).toBeNull();
  });

  test("a knowledge base editor change that only removes keeps “Allow for this chat”", () => {
    render(
      <Tree>
        <SidekickChangeCard
          part={updatePart({ knowledge_editor: { contexts: { "kb-1": { create: false, update: false } } } })}
          addToolApprovalResponse={vi.fn()}
          onApproveForChat={vi.fn()}
        />
      </Tree>,
    );
    expect(screen.getByText("No access")).toBeTruthy();
    expect(screen.queryByText("The agent will save to these knowledge bases without asking.")).toBeNull();
    expect(screen.getByRole("button", { name: "Allow for this chat" })).toBeTruthy();
  });

  test("when the knowledge bases cannot be loaded, Allow stays off with a retry; after a retry the lines and Allow appear", () => {
    const approve = vi.fn();
    const card = () => (
      <Tree>
        <SidekickChangeCard
          part={updatePart({ knowledge_editor: { contexts: { "kb-1": { create: false, update: false } } } })}
          addToolApprovalResponse={approve}
          onApproveForChat={vi.fn()}
        />
      </Tree>
    );
    contextsQuery.failed = true;
    const { rerender } = render(card());
    expect(screen.getByRole("alert").textContent).toContain("Couldn't load the knowledge bases");
    expect(allowOnce().disabled).toBe(true);
    expect((screen.getByRole("button", { name: "Allow for this chat" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(contextsQuery.refetch).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Deny" }));
    expect(approve).toHaveBeenCalledWith({ id: "ap-1", approved: false });

    contextsQuery.failed = false;
    rerender(card());
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByText("Writes to Manuals")).toBeTruthy();
    expect(allowOnce().disabled).toBe(false);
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

describe("SidekickChangeCard: the target agent", () => {
  test("while it loads, Allow is off and the card says it is loading", () => {
    render(
      <Tree>
        <SidekickChangeCard part={withAgent("slow", { instructions: "x" })} addToolApprovalResponse={vi.fn()} onApproveForChat={vi.fn()} />
      </Tree>,
    );
    expect(screen.getByText("Change “this agent”?")).toBeTruthy();
    expect(screen.getByText("Loading the agent…")).toBeTruthy();
    expect(allowOnce().disabled).toBe(true);
    expect((screen.getByRole("button", { name: "Allow for this chat" }) as HTMLButtonElement).disabled).toBe(true);
  });

  test("once loaded, its name is in the title and Allow works", () => {
    const approve = vi.fn();
    render(
      <Tree>
        <SidekickChangeCard part={updatePart({ instructions: "x" })} addToolApprovalResponse={approve} onApproveForChat={vi.fn()} />
      </Tree>,
    );
    expect(screen.getByText("Change “Support”?")).toBeTruthy();
    expect(screen.queryByText("Loading the agent…")).toBeNull();
    expect(allowOnce().disabled).toBe(false);
    fireEvent.click(allowOnce());
    expect(approve).toHaveBeenCalledWith({ id: "ap-1", approved: true });
  });

  test.each([
    ["the lookup fails", "broken"],
    ["the agent comes back empty", "gone"],
  ])("when %s, the card says so with a retry; Allow stays off, Deny works", (_case, id) => {
    const approve = vi.fn();
    render(
      <Tree>
        <SidekickChangeCard part={withAgent(id, { instructions: "x" })} addToolApprovalResponse={approve} onApproveForChat={vi.fn()} />
      </Tree>,
    );
    expect(screen.getByRole("alert").textContent).toContain("Couldn't load this agent");
    expect(screen.getByText("Change “this agent”?")).toBeTruthy();
    expect(allowOnce().disabled).toBe(true);
    fireEvent.click(allowOnce());
    expect(approve).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(agentQuery.refetch).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Deny" }));
    expect(approve).toHaveBeenCalledWith({ id: "ap-1", approved: false });
  });

  test("a create has nothing to load: Allow is on, and it says the agent starts private", () => {
    render(
      <Tree>
        <SidekickChangeCard part={createPart({ name: "Onboarding" })} addToolApprovalResponse={vi.fn()} onApproveForChat={vi.fn()} />
      </Tree>,
    );
    expect(allowOnce().disabled).toBe(false);
    expect(screen.queryByText("Loading the agent…")).toBeNull();
    expect(screen.getByText(/The new agent starts private to you, and you can edit it\./)).toBeTruthy();
  });

  test("a short before/after row names both for a screen reader", () => {
    render(
      <Tree>
        <SidekickChangeCard part={updatePart({ name: "Helpdesk" })} addToolApprovalResponse={vi.fn()} onApproveForChat={vi.fn()} />
      </Tree>,
    );
    const row = screen.getByText("Helpdesk").closest("dd")!;
    expect(row.textContent).toBe("was Support → , now Helpdesk");
    expect(screen.getByText("was").className).toContain("sr-only");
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
    expect(screen.getByText("Not changed: this agent has unsaved edits on screen.")).toBeTruthy();
    // The backend's own text stays, below the lead.
    expect(screen.getByText("This agent has unsaved edits on screen.")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Open agent" })).toBeNull();
  });

  test.each([
    ["sidekick_no_access", "You have no access to the agent a1, or it does not exist.", "Not changed: you don't have access to this."],
    ["sidekick_error", "Unknown tool id: web.", "The change could not be made."],
  ])("%s leads with a localised line and keeps the backend text as detail", (type, result, lead) => {
    render(
      <Tree>
        <SidekickChangeCard
          part={updatePart({ instructions: "x" }, { state: "output-available", output: { type, result } })}
          addToolApprovalResponse={vi.fn()}
          onApproveForChat={vi.fn()}
        />
      </Tree>,
    );
    expect(screen.getByText(lead)).toBeTruthy();
    expect(screen.getByText(result)).toBeTruthy();
  });

  test("a create that made the agent but failed after offers to open it", () => {
    const id = "0b9f6a52-3c1e-4f7a-9d2b-1e2f3a4b5c6d";
    const result = `Agent "Onboarding" was created (id ${id}), but the remaining changes were not applied: Unknown tool id: web.`;
    render(
      <Tree>
        <SidekickChangeCard
          part={createPart({ name: "Onboarding", tools: { enable: ["web"] } }, { state: "output-available", output: { type: "sidekick_error", result } })}
          addToolApprovalResponse={vi.fn()}
          onApproveForChat={vi.fn()}
        />
      </Tree>,
    );
    expect(screen.getByText("The agent was created, but the other changes were not applied.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Open agent" }).getAttribute("href")).toBe(`/agents/edit/${id}`);
  });
});
