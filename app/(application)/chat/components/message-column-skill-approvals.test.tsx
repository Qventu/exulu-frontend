// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The column reads the connector list when it mounts; these tests are not about it.
vi.mock("@/lib/connectors", async (orig) => ({
  ...(await orig<typeof import("@/lib/connectors")>()),
  useConnectors: () => ({ list: [], status: "ready" }),
}));
vi.mock("@/components/lottie", () => ({ default: () => null }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/chat",
  useSearchParams: () => new URLSearchParams(),
}));

const mocks = vi.hoisted(() => ({ review: null as unknown }));
vi.mock("@apollo/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@apollo/client")>();
  return {
    ...actual,
    useMutation: vi.fn(() => [vi.fn(), { loading: false }]),
    useQuery: vi.fn((q: unknown, options?: { skip?: boolean }) => {
      const op = (q as { definitions?: Array<{ name?: { value?: string } }> })?.definitions?.[0]?.name?.value ?? "";
      if (options?.skip || op !== "SkillRequestReview") return { data: undefined, loading: false, refetch: vi.fn() };
      return { data: { skillRequestReview: mocks.review }, loading: false, refetch: vi.fn() };
    }),
    useApolloClient: vi.fn(() => ({ query: vi.fn() })),
  };
});

import { UserContext } from "@/app/(application)/authenticated";
import { resetChangeTracking } from "@/lib/sidekick/change-tracking";
import en from "@/messages/en.json";

import { isSkillRequestRefused } from "./integration-approval";
import { ChatShellContext, type ChatShellContextValue } from "./chat-shell";
import { MessageColumn } from "./message-column";

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
vi.stubGlobal("ResizeObserver", ResizeObserverStub);

const respond = vi.fn();
const approveToolForChat = vi.fn();
beforeEach(() => {
  resetChangeTracking();
  respond.mockClear();
  approveToolForChat.mockClear();
  mocks.review = {
    actions: [
      {
        action: "update_deal",
        description: "Update a deal",
        path: "/deals",
        fingerprint: "fp-update",
        method: "POST",
        host: "api.example.com",
        changesData: true,
        hostApproved: true,
        definitionApproved: true,
        keys: [],
        ready: true,
      },
    ],
    approver: { hosts: true, keys: true },
    waiting: { hosts: [], keys: [] },
  };
});
afterEach(cleanup);

const controllerWith = (parts: unknown[]) =>
  ({
    addToolApprovalResponse: respond,
    approveToolForChat,
    regenerate: vi.fn(),
    setMessages: vi.fn(),
    addFileItem: vi.fn(),
    sendQuestionAnswer: vi.fn(),
    claimChecks: {},
    agent: { id: "a1", name: "Support" },
    messages: [
      { id: "u1", role: "user", parts: [{ type: "text", text: "go" }] },
      { id: "m1", role: "assistant", metadata: {}, parts },
    ],
    status: "ready",
    catchingUp: false,
    session: { id: "s1", project: "" },
    writeAccess: true,
  }) as never;

const column = (parts: unknown[], shell: Partial<ChatShellContextValue> | null = null) => (
  <NextIntlClientProvider locale="en" messages={en}>
    <UserContext.Provider value={{ user: { id: 1, super_admin: true } } as never}>
      <ChatShellContext.Provider value={shell as ChatShellContextValue | null}>
        <MessageColumn controller={controllerWith(parts)} />
      </ChatShellContext.Provider>
    </UserContext.Provider>
  </NextIntlClientProvider>
);

const decide = (input: Record<string, unknown> = {}) => ({
  type: "tool-sidekick_integration_decide",
  toolCallId: "d1",
  state: "approval-requested",
  input: { skill: "crm", decision: "allow", fingerprints: { update_deal: "fp-update" }, ...input },
  approval: { id: "ap-d1" },
});

describe("MessageColumn: approving an integration outside the Sidekick panel", () => {
  it("gets the integration card, not the generic one that offers Allow for this chat", () => {
    render(column([decide()], null));
    expect(screen.getByText("Approve an integration")).toBeTruthy();
    expect(screen.queryByText("Run sidekick integration decide?")).toBeNull();
    expect(screen.queryByRole("button", { name: "Allow for this chat" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Allow once" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Allow" }));
    expect(respond).toHaveBeenCalledWith({
      id: "ap-d1",
      approved: true,
      reason: JSON.stringify({ v: 1, kind: "integration_review", reviewed: { update_deal: "fp-update" } }),
    });
    expect(approveToolForChat).not.toHaveBeenCalled();
  });

  it("a deny decision outside the panel is the plain card", () => {
    render(column([decide({ decision: "deny" })], null));
    expect(screen.getByText("The Sidekick proposes to leave this unapproved.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Allow for this chat" })).toBeNull();
  });

  it("inside the panel it is the same card", () => {
    render(column([decide()], { sidekickSurface: true }));
    expect(screen.getByText("Approve an integration")).toBeTruthy();
  });

  it("other Sidekick op parts still fall back to the generic card outside the panel", () => {
    render(column([{ type: "tool-sidekick_routine_run", toolCallId: "r1", state: "approval-requested", input: { routineId: "r" }, approval: { id: "ap-r1" } }], null));
    expect(screen.getByText("Run sidekick routine run?")).toBeTruthy();
  });
});

describe("MessageColumn: a refused request action", () => {
  const run = (state: string, extra: Record<string, unknown> = {}) => ({
    type: "tool-run_skill_action",
    toolCallId: "k1",
    state,
    input: { skill: "crm", action: "update_deal", inputs: {} },
    ...extra,
  });
  const refused = { type: "skill_request_refused", result: "The address is not approved yet." };

  it("shows the plain-words result, with hidden characters made visible", () => {
    render(column([run("output-available", { output: { ...refused, result: "Not\u{E0041} approved." } })]));
    expect(screen.getByText("The action was not run.")).toBeTruthy();
    expect(screen.getByText("Not‹U+E0041› approved.")).toBeTruthy();
  });

  it("the approval card wins while the call still waits for approval", () => {
    render(column([run("approval-requested", { approval: { id: "ap-k1" }, output: refused })]));
    expect(screen.getByText("Change data in another system?")).toBeTruthy();
    expect(screen.queryByText("The action was not run.")).toBeNull();
  });

  it("isSkillRequestRefused is true only for a finished run_skill_action with that output", () => {
    expect(isSkillRequestRefused(run("output-available", { output: refused }))).toBe(true);
    expect(isSkillRequestRefused(run("approval-requested", { output: refused }))).toBe(false);
    expect(isSkillRequestRefused(run("output-available", { output: { type: "other" } }))).toBe(false);
    expect(isSkillRequestRefused({ ...run("output-available", { output: refused }), type: "tool-bash" })).toBe(false);
    expect(isSkillRequestRefused(null)).toBe(false);
    expect(isSkillRequestRefused(undefined)).toBe(false);
  });
});
