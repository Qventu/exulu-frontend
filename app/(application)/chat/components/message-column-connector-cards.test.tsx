// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The column reads the connector list when it mounts; these tests are not about it.
vi.mock("@/lib/connectors", async (orig) => ({
  ...(await orig<typeof import("@/lib/connectors")>()),
  useConnectors: () => ({ list: [], status: "ready" }),
  // What the review card loads from the server.
  loadConnectorReviewList: async () => ({
    ok: true,
    own: true,
    storedAt: null,
    tools: [{ name: "read_deal", description: "Reads a deal", readOnlyHint: true, state: "new", fingerprint: "fp1", setting: null, inputs: [] }],
  }),
}));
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

const list = {
  type: "tool-sidekick_connector_tools",
  toolCallId: "t1",
  state: "output-available",
  input: { connector: "crm" },
  output: {
    type: "sidekick_connector_tools",
    connector: { id: "c1", name: "crm", url: "https://mcp.example.com/mcp" },
    tools: [{ name: "read_deal", description: "Reads a deal", readOnlyHint: true, state: "new", fingerprint: "fp1" }],
    waitsFor: ["review"],
    whoCanApprove: "A super admin",
    result: "1 tool",
  },
};

describe("MessageColumn: the connector cards", () => {
  it("the review card loads its definitions from the server, on any surface, with no allow-for-chat", async () => {
    render(
      column([
        list,
        { type: "tool-sidekick_connector_review", toolCallId: "r1", state: "approval-requested", input: { connector: "crm" }, approval: { id: "ap-r1" } },
      ]),
    );
    expect(await screen.findByText("Reads a deal")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Allow for this chat" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Save review" }));
    expect(respond).toHaveBeenCalledWith({
      id: "ap-r1",
      approved: true,
      reason: JSON.stringify({ v: 1, kind: "connector_review", tools: { read_deal: { choice: "reads", fingerprint: "fp1" } } }),
    });
    expect(approveToolForChat).not.toHaveBeenCalled();
  });

  it("the propose and remove cards are their own cards, not the generic approval", () => {
    render(
      column([
        { type: "tool-sidekick_connector_propose", toolCallId: "p1", state: "approval-requested", input: { name: "crm", description: "d", url: "https://mcp.example.com/mcp" }, approval: { id: "ap-p1" } },
        { type: "tool-sidekick_connector_remove", toolCallId: "d1", state: "approval-requested", input: { connector: "crm" }, approval: { id: "ap-d1" } },
      ]),
    );
    expect(screen.getByText("Allow a connection to another system?")).toBeTruthy();
    expect(screen.getByText("Remove this connector?")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Allow for this chat" })).toBeNull();
  });

  it("a finished app details call is a result with the redirect address in view, not a closed trace", () => {
    render(
      column([
        {
          type: "tool-sidekick_connector_app",
          toolCallId: "a1",
          state: "output-available",
          input: { connector: "crm", clientId: "id", hasClientSecret: true },
          output: {
            type: "sidekick_connector_app",
            connector: { id: "c1", name: "crm", url: "https://mcp.example.com/mcp" },
            redirectAddress: "https://imp.example.com/connectors/callback",
            waitsFor: ["first_sign_in"],
            whoCanApprove: "",
            result: "The app details of \"crm\" were saved.",
          },
        },
      ]),
    );
    expect(screen.getByText("The app details of “crm” were saved.")).toBeTruthy();
    expect(screen.getByText("https://imp.example.com/connectors/callback")).toBeTruthy();
  });

  it("a finished tool list uses the plain label, not the raw tool name", () => {
    render(column([list]));
    expect(screen.getByText("Listing the connector's tools")).toBeTruthy();
  });
});
