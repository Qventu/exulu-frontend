// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock("@/lib/api/client", () => ({ request: mocks.request }));
vi.mock("@/components/lottie", () => ({ default: () => null }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/chat",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@apollo/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@apollo/client")>();
  return {
    ...actual,
    useMutation: vi.fn(() => [vi.fn(), { loading: false }]),
    useQuery: vi.fn(() => ({ data: undefined, loading: false, refetch: vi.fn() })),
    useApolloClient: vi.fn(() => ({ query: vi.fn() })),
  };
});

import { resetConnectorsCache } from "@/lib/connectors";
import { UserContext } from "@/app/(application)/authenticated";
import en from "@/messages/en.json";

import { ChatShellContext, type ChatShellContextValue } from "./chat-shell";
import { MessageColumn } from "./message-column";

vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);

const respond = vi.fn();
const approveToolForChat = vi.fn();
beforeEach(() => {
  resetConnectorsCache();
  mocks.request.mockReset();
  mocks.request.mockResolvedValue({ ok: true, connectors: [] });
  respond.mockClear();
  approveToolForChat.mockClear();
});
afterEach(cleanup);

const column = (parts: unknown[], shell: Partial<ChatShellContextValue> | null = null) => (
  <NextIntlClientProvider locale="en" messages={en}>
    <UserContext.Provider value={{ user: { id: 1, super_admin: true } } as never}>
      <ChatShellContext.Provider value={shell as ChatShellContextValue | null}>
        <MessageColumn
          controller={
            {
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
            } as never
          }
        />
      </ChatShellContext.Provider>
    </UserContext.Provider>
  </NextIntlClientProvider>
);


const connectorsBody = {
  ok: true,
  connectors: [
    {
      id: "c1",
      name: "tracker",
      description: "Issues",
      ready: true,
      connected: true,
      tools: [{ toolName: "tracker_create_issue", name: "create_issue", description: "Creates one issue.", changesData: true }],
    },
  ],
};
const approval = {
  type: "tool-tracker_create_issue",
  toolCallId: "t1",
  state: "approval-requested",
  input: { title: "Fix the login" },
  approval: { id: "ap-1" },
};

describe("connector tool approval in the message column", () => {
  it("shows the connector card once the list is read, and asks for the list only because an approval waits", async () => {
    mocks.request.mockResolvedValue(connectorsBody);
    render(column([approval]));
    expect(await screen.findByText("Allow this change in tracker?")).toBeTruthy();
    expect(mocks.request).toHaveBeenCalledWith("/connectors", "GET");
    expect(screen.queryByText("Allow for this chat")).toBeNull();
    fireEvent.click(screen.getByText("Allow once"));
    expect(respond).toHaveBeenCalledWith({ id: "ap-1", approved: true });
  });

  it("keeps the generic card when the list cannot be read", async () => {
    mocks.request.mockRejectedValue(new Error("401"));
    render(column([approval]));
    expect(await screen.findByText("Run tracker create issue?")).toBeTruthy();
    await new Promise((r) => setTimeout(r, 10));
    expect(screen.getByText("Allow for this chat")).toBeTruthy();
  });

  it("does not ask for the list when nothing waits for an approval", async () => {
    render(column([{ type: "text", text: "hello" }]));
    await new Promise((r) => setTimeout(r, 10));
    expect(mocks.request).not.toHaveBeenCalled();
  });
});

describe("the tool list with a Connect address next to it", () => {
  const withOauth = {
    type: "tool-sidekick_connector_tools",
    toolCallId: "t9",
    state: "output-available",
    input: { connector: "crm" },
    output: {
      type: "sidekick_connector_tools",
      connector: { id: "c1", name: "crm", url: "https://mcp.example.com/mcp" },
      tools: [{ name: "read_deal", description: "Reads a deal", readOnlyHint: true, state: "new", fingerprint: "fp1", setting: null }],
      source: "stored",
      oauth: { authorizationUrl: "https://auth.example.com/authorize?x=1" },
      waitsFor: ["review"],
      whoCanApprove: "A super admin",
      result: "1 tool",
    },
  };
  const review = {
    type: "tool-sidekick_connector_review",
    toolCallId: "t10",
    state: "approval-requested",
    input: { connector: "crm", fingerprints: { read_deal: "fp1" } },
    approval: { id: "ap-r" },
  };

  it("still offers the Connect button", () => {
    render(column([withOauth]));
    expect(screen.getByRole("button", { name: "Connect" })).toBeTruthy();
  });

  it("still lets the review card read the tool list from that output", () => {
    render(column([withOauth, review]));
    expect(screen.getByText("read_deal")).toBeTruthy();
    expect(screen.getByText("Reads a deal")).toBeTruthy();
  });
});
