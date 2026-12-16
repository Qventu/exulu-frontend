// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/components/lottie", () => ({ default: () => null }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/agents/edit/a1",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@apollo/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@apollo/client")>();
  return {
    ...actual,
    useMutation: vi.fn(() => [vi.fn(), { loading: false }]),
    useQuery: vi.fn(() => ({ data: undefined, loading: false, refetch: vi.fn() })),
  };
});

import { UserContext } from "@/app/(application)/authenticated";
import en from "@/messages/en.json";

import { ChatShellContext, type ChatShellContextValue } from "./chat-shell";
import { MessageColumn } from "./message-column";

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
vi.stubGlobal("ResizeObserver", ResizeObserverStub);

afterEach(cleanup);

const AGENT = { id: "sk", name: "Sidekick" } as never;
const update = (id: string) => ({
  type: "tool-sidekick_agent_update",
  toolCallId: id,
  state: "approval-requested",
  input: { agentId: "a1", changes: { description: `Desc ${id}` } },
  approval: { id: `ap-${id}` },
});

const messages = [
  { id: "u1", role: "user", parts: [{ type: "text", text: "rename it" }] },
  {
    id: "m1",
    role: "assistant",
    metadata: {},
    parts: [
      { type: "tool-sidekick_read", toolCallId: "r1", state: "output-available", input: { what: "agents" }, output: { type: "sidekick_read", data: [], truncated: false, result: "[]" } },
      { type: "text", text: "Here is the proposal." },
      update("c1"),
      update("c2"),
    ],
  },
] as never[];

const STABLE = {
  addToolApprovalResponse: vi.fn(),
  approveToolForChat: vi.fn(),
  regenerate: vi.fn(),
  setMessages: vi.fn(),
  addFileItem: vi.fn(),
  sendQuestionAnswer: vi.fn(),
  claimChecks: {},
};
const controller = {
  ...STABLE,
  agent: AGENT,
  messages,
  status: "ready",
  catchingUp: false,
  session: { id: "s1", project: "" },
  writeAccess: true,
} as never;

const USER = { user: { id: 1, super_admin: true } };
const column = (shell: Partial<ChatShellContextValue> | null) => (
  <NextIntlClientProvider locale="en" messages={en}>
    <UserContext.Provider value={USER as never}>
      <ChatShellContext.Provider value={shell as ChatShellContextValue | null}>
        <MessageColumn controller={controller} />
      </ChatShellContext.Provider>
    </UserContext.Provider>
  </NextIntlClientProvider>
);

describe("MessageColumn: Sidekick parts", () => {
  it("in the Sidekick panel, two change calls in a row each get their own card", () => {
    render(column({ sidekickSurface: true }));
    expect(screen.getAllByText("Change “this agent”?")).toHaveLength(2);
    expect(screen.getAllByText("Allow once")).toHaveLength(2);
    expect(screen.getByText("Desc c1")).toBeTruthy();
    expect(screen.getByText("Desc c2")).toBeTruthy();
    expect(screen.getByText("Looking something up")).toBeTruthy();
  });

  it("outside the panel, a Sidekick change part falls back to the generic approval", () => {
    render(column(null));
    expect(screen.queryByText("Desc c1")).toBeNull();
    expect(screen.getAllByText("Run sidekick agent update?")).toHaveLength(2);
  });
});
