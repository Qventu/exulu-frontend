// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock("@/lib/api/client", () => ({ request: mocks.request, getToken: async () => "tok" }));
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
import de from "@/messages/de.json";
import en from "@/messages/en.json";

import { ChatShellContext, type ChatShellContextValue } from "./chat-shell";
import { OauthConnectCard } from "./credential-request-card";
import { MessageColumn } from "./message-column";

vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);

const CONNECTOR_ROWS = [{ id: "c1", type: "connector", name: "", config: [] }];
const respond = vi.fn();
const approveToolForChat = vi.fn();
const sendUserMessage = vi.fn();
beforeEach(() => {
  sendUserMessage.mockClear();
  resetConnectorsCache();
  mocks.request.mockReset();
  mocks.request.mockResolvedValue({ ok: true, connectors: [] });
  respond.mockClear();
  approveToolForChat.mockClear();
});
afterEach(cleanup);

const column = (parts: unknown[], shell: Partial<ChatShellContextValue> | null = null, guestMode = false, tools: unknown = CONNECTOR_ROWS) => (
  <NextIntlClientProvider locale="en" messages={en}>
    <UserContext.Provider value={{ user: { id: 1, super_admin: true } } as never}>
      <ChatShellContext.Provider value={shell as ChatShellContextValue | null}>
        <MessageColumn
          guestMode={guestMode}
          controller={
            {
              addToolApprovalResponse: respond,
              approveToolForChat,
              regenerate: vi.fn(),
              setMessages: vi.fn(),
              addFileItem: vi.fn(),
              sendQuestionAnswer: vi.fn(),
              sendUserMessage,
              claimChecks: {},
              agent: { id: "a1", name: "Support", tools },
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
      tools: [
        { toolName: "tracker_create_issue", name: "create_issue", description: "Creates one issue.", changesData: true },
        { toolName: "tracker_list_issues", name: "list_issues", description: "Lists issues.", changesData: false },
      ],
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
  it("reads the list when the column mounts, so the connector card is there on the first approval", async () => {
    mocks.request.mockResolvedValue(connectorsBody);
    const view = render(column([{ type: "text", text: "hello" }]));
    await waitFor(() => expect(mocks.request).toHaveBeenCalledWith("/connectors", "GET"));
    expect(mocks.request).toHaveBeenCalledTimes(1);
    view.rerender(column([approval]));
    expect(await screen.findByText("Allow this change in tracker?")).toBeTruthy();
    expect(screen.queryByText("Allow for this chat")).toBeNull();
    fireEvent.click(screen.getByText("Allow once"));
    expect(respond).toHaveBeenCalledWith({ id: "ap-1", approved: true });
  });

  it("while the list is still loading the generic card does not offer 'allow for this chat', then switches", async () => {
    let resolve!: (v: unknown) => void;
    mocks.request.mockReturnValue(new Promise((r) => (resolve = r)));
    render(column([approval]));
    expect(await screen.findByText("Run tracker create issue?")).toBeTruthy();
    expect(screen.queryByText("Allow for this chat")).toBeNull();
    resolve(connectorsBody);
    expect(await screen.findByText("Allow this change in tracker?")).toBeTruthy();
  });

  it("after a failure the old behaviour returns (the button), and the next pending approval asks again", async () => {
    mocks.request.mockRejectedValueOnce(new Error("500"));
    const view = render(column([{ type: "text", text: "hello" }]));
    await waitFor(() => expect(mocks.request).toHaveBeenCalledTimes(1));
    mocks.request.mockResolvedValueOnce(new Promise(() => {}));
    view.rerender(column([{ ...approval, toolCallId: "t2" }]));
    expect(await screen.findByText("Run tracker create issue?")).toBeTruthy();
    expect(screen.getByText("Allow for this chat")).toBeTruthy();
    await waitFor(() => expect(mocks.request).toHaveBeenCalledTimes(2));
  });

  it("an agent without a connector row keeps the button while nothing is known, and makes no request", async () => {
    render(column([approval], null, false, [{ id: "bash", type: "function", name: "bash", config: [] }]));
    expect(await screen.findByText("Run tracker create issue?")).toBeTruthy();
    expect(screen.getByText("Allow for this chat")).toBeTruthy();
    expect(mocks.request).not.toHaveBeenCalled();
  });

  it("reads the agent's rows from a JSON string too", async () => {
    mocks.request.mockResolvedValue(connectorsBody);
    render(column([approval], null, false, JSON.stringify(CONNECTOR_ROWS)));
    expect(await screen.findByText("Allow this change in tracker?")).toBeTruthy();
  });

  it("does not ask for the list on a guest surface", async () => {
    render(column([approval], null, true));
    expect(await screen.findByText("Run tracker create issue?")).toBeTruthy();
    expect(screen.getByText("Allow for this chat")).toBeTruthy();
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
    input: { connector: "crm" },
    approval: { id: "ap-r" },
  };

  it("still offers the Connect button", () => {
    render(column([withOauth]));
    expect(screen.getByRole("button", { name: "Connect" })).toBeTruthy();
  });

  it("the review card next to it loads its tool list from the server, not from that output", async () => {
    mocks.request.mockImplementation(async (path: string) =>
      path.startsWith("/connectors/review-list")
        ? { ok: true, own: true, storedAt: null, tools: [{ name: "read_deal", description: "From the server", readOnlyHint: true, state: "new", fingerprint: "fp1", setting: null, inputs: [] }] }
        : { ok: true, connectors: [] },
    );
    render(column([withOauth, review]));
    expect(await screen.findByText("From the server")).toBeTruthy();
    expect(mocks.request).toHaveBeenCalledWith("/connectors/review-list?connector=crm", "GET");
    expect(screen.queryByText("Reads a deal")).toBeNull();
  });
});

describe("only a connector tool that changes data gets the connector card", () => {
  const reading = { type: "tool-tracker_list_issues", toolCallId: "t3", state: "approval-requested", input: { q: "open" }, approval: { id: "ap-3" } };

  it("a reading connector tool keeps the generic card", async () => {
    mocks.request.mockResolvedValue(connectorsBody);
    render(column([reading]));
    await waitFor(() => expect(mocks.request).toHaveBeenCalled());
    expect(await screen.findByText("Run tracker list issues?")).toBeTruthy();
    expect(screen.queryByText(/Allow this change in tracker/)).toBeNull();
  });

  it("a run of reading calls keeps the generic group card", async () => {
    mocks.request.mockResolvedValue(connectorsBody);
    render(column([reading, { ...reading, toolCallId: "t4", approval: { id: "ap-4" } }]));
    await waitFor(() => expect(mocks.request).toHaveBeenCalled());
    expect(await screen.findByText("Run tracker list issues 2 times?")).toBeTruthy();
    expect(screen.queryByText(/changes in tracker/)).toBeNull();
  });
});

describe("the Connect card names the connector", () => {
  const authorizationUrl = "https://auth.example.com/authorize?x=1";

  it("a stored tool list: the connector of the output", () => {
    render(
      column([
        {
          type: "tool-sidekick_connector_tools",
          toolCallId: "t5",
          state: "output-available",
          input: { connector: "crm" },
          output: {
            type: "sidekick_connector_tools",
            connector: { id: "c9", name: "crm", url: "https://mcp.example.com/mcp" },
            tools: [],
            source: "stored",
            oauth: { authorizationUrl },
            waitsFor: [],
            whoCanApprove: "",
            result: "0 tools",
          },
        },
      ]),
    );
    expect(screen.getByText("Connect crm")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "I've connected — retry" }));
    expect(sendUserMessage).toHaveBeenCalledWith("crm connected — please retry.");
  });

  it("the Sidekick's Connect output without a connector: the connector the call names", () => {
    render(
      column([
        {
          type: "tool-sidekick_connector_tools",
          toolCallId: "t6",
          state: "output-available",
          input: { connector: "crm" },
          output: { result: "crm is not connected for you yet.", oauth: { authorizationUrl } },
        },
      ]),
    );
    expect(screen.getByText("Connect crm")).toBeTruthy();
  });

  it("a connector tool in a chat: the connector it belongs to", async () => {
    mocks.request.mockResolvedValue(connectorsBody);
    render(
      column([
        {
          type: "tool-tracker_create_issue",
          toolCallId: "t7",
          state: "output-available",
          input: { title: "x" },
          output: { result: "tracker is not connected for this person yet.", oauth: { authorizationUrl } },
        },
      ]),
    );
    expect(await screen.findByText("Connect tracker")).toBeTruthy();
  });

  it("is written in German with the formal address", () => {
    render(
      <NextIntlClientProvider locale="de" messages={de}>
        <OauthConnectCard toolCallId="t8" payload={{ authorizationUrl } as never} providerLabel="crm" onSubmitted={vi.fn()} />
      </NextIntlClientProvider>,
    );
    const text = document.body.textContent ?? "";
    expect(text).toContain("Verbinden Sie Ihr Konto");
    expect(text).not.toMatch(/\b(dein|deine|Verbinde|komm)\b/);
  });
});

describe("a connector tool that was not run", () => {
  it("a refusal is a plain result with the sentence in view, not a finished trace", async () => {
    render(
      column([
        {
          type: "tool-tracker_create_issue",
          toolCallId: "t11",
          state: "output-available",
          input: { title: "x" },
          output: { type: "connector_refused", result: "tracker did not complete the call (protocol). The other system answered: bad\u202Einput" },
        },
      ]),
    );
    expect(screen.getByText("The tool of the connector was not run.")).toBeTruthy();
    const sentence = screen.getByText(/did not complete the call/);
    expect(sentence.textContent).toBe("tracker did not complete the call (protocol). The other system answered: bad‹U+202E›input");
    expect(screen.queryByText(/"type"/)).toBeNull();
  });

  it("an unavailable tool says so in plain words", async () => {
    render(
      column([
        {
          type: "tool-tracker_create_issue",
          toolCallId: "t12",
          state: "output-available",
          input: { title: "x" },
          output: { type: "connector_unavailable", result: "\"create_issue\" in tracker is not available right now: it was turned off or waits for a new review." },
        },
      ]),
    );
    expect(screen.getByText("The tool of the connector is not available.")).toBeTruthy();
    expect(screen.getByText(/is not available right now/)).toBeTruthy();
  });
});
