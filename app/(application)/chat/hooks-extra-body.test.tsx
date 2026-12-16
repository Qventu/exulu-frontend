// @vitest-environment jsdom
/**
 * Sidekick foundation, task 8: what a host adds to the request body, the
 * model a host can require, and a route refusal's `detail` text.
 *
 * - `extraBody` is merged in `prepareSendMessagesRequest`, the one callback
 *   every request passes through (sendUserMessage, sendQuestionAnswer,
 *   regenerate, the automatic resend after an approval answer). The tests
 *   drive the REAL DefaultChatTransport the hook builds — the one from the
 *   first render, as the real useChat keeps it — with `fetch` stubbed, and
 *   read the body that would have gone out.
 * - Without `extraBody` the body has no `sidekickContext` key at all: the
 *   /chat page and the artifact panel send what they sent before.
 * - The context is read at send time: a screen that registers another
 *   entity between two sends changes the second body.
 *
 * Mock harness follows hooks-session-path.test.tsx.
 */
import { act, cleanup, render, renderHook } from "@testing-library/react";
import type { DefaultChatTransport, UIMessage } from "ai";
import * as React from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import de from "@/messages/de.json";
import { ConfigContext, type ConfigContextType } from "@/components/shell/config-context";
import { LanguageProvider } from "@/components/shell/language-provider";
import { UserContext } from "@/app/(application)/authenticated";
import {
  SidekickProvider,
  useSidekick,
  useSidekickPage,
} from "@/components/sidekick/sidekick-provider";
import type { SidekickEntity } from "@/lib/sidekick/types";
import type { Agent } from "@/types/models/agent";
import type { AgentSession } from "@/types/models/agent-session";

vi.mock("@ai-sdk/react", () => ({ useChat: vi.fn() }));
vi.mock("@/lib/api/session-files", () => ({
  sessionFilesApi: { list: vi.fn().mockResolvedValue({ files: [] }) },
}));
vi.mock("@/lib/api/claim-check", () => ({
  postClaimCheck: vi.fn().mockResolvedValue({}),
  getSessionClaimChecks: vi.fn().mockResolvedValue({}),
}));
vi.mock("@/lib/demo/flag", () => ({ isDemoMode: vi.fn(() => false) }));
vi.mock("@/lib/api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api/client")>()),
  getToken: vi.fn(async () => "token"),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/agents/agent-7",
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("@apollo/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@apollo/client")>();
  return {
    ...actual,
    useQuery: vi.fn(() => ({
      data: undefined,
      previousData: undefined,
      loading: false,
      refetch: vi.fn(),
      startPolling: vi.fn(),
      stopPolling: vi.fn(),
    })),
    useMutation: vi.fn(() => [vi.fn().mockResolvedValue({}), { loading: false }]),
  };
});

import { useChat } from "@ai-sdk/react";
import { useChatSession } from "./hooks";

const mockUseChat = vi.mocked(useChat);

const AGENT: Agent = {
  id: "agent-1",
  type: "agent",
  name: "Agent",
  slug: "/agents/run",
  model: "gpt-x",
  suggestions_enabled: false,
};

const SESSION = {
  id: "session-1",
  agent: "agent-1",
  title: "Session",
  created_by: 1,
  session_items: [],
  rights_mode: "private",
  createdAt: "2026-12-16T10:00:00.000Z",
  updatedAt: "2026-12-16T10:00:00.000Z",
  metadata: {},
  project: "",
} as unknown as AgentSession;

// Fixed identities: see hooks-session-path.test.tsx for why.
const USER = { id: 1, super_admin: true, role: { name: "admin", agents: "write" } };
const USER_CTX = { user: USER };
const CONFIG = {
  backend: "http://backend/",
  google_client_id: "",
  auth_mode: "regular",
  sidekick: { enabled: true, recommendedModel: null, agentId: "sk-agent" },
} as unknown as ConfigContextType;

function Wrapper({ children }: { children: React.ReactNode }) {
  return (
    <ConfigContext.Provider value={CONFIG}>
      <UserContext.Provider value={USER_CTX}>
        <LanguageProvider initialLocale="de" initialMessages={de}>
          <SidekickProvider user={USER}>{children}</SidekickProvider>
        </LanguageProvider>
      </UserContext.Provider>
    </ConfigContext.Provider>
  );
}

const MESSAGE: UIMessage = {
  id: "m1",
  role: "user",
  parts: [{ type: "text", text: "hi" }],
};

const fetchMock = vi.fn();

/** Sends one message through the transport the hook built on its FIRST
 *  render (the real useChat keeps that one for good) and returns the JSON
 *  body that went to fetch. */
async function sendThroughTransport(body: Record<string, unknown> = {}) {
  const options = mockUseChat.mock.calls[0][0] as { transport: DefaultChatTransport<UIMessage> };
  fetchMock.mockClear();
  await options.transport
    .sendMessages({
      trigger: "submit-message",
      chatId: "chat-1",
      messageId: undefined,
      messages: [MESSAGE],
      abortSignal: undefined,
      body,
    })
    .catch(() => {});
  expect(fetchMock).toHaveBeenCalledTimes(1);
  const init = fetchMock.mock.calls[0][1] as { body: string };
  return JSON.parse(init.body) as Record<string, unknown>;
}

beforeEach(() => {
  mockUseChat.mockReturnValue({
    messages: [],
    status: "ready",
    sendMessage: vi.fn(),
    stop: vi.fn(),
    regenerate: vi.fn(),
    setMessages: vi.fn(),
    addToolApprovalResponse: vi.fn(),
  } as never);
  // Any status will do: the body is what is under test. A 400 also keeps the
  // transport from reading a stream.
  fetchMock.mockImplementation(async () => new Response("{}", { status: 400 }));
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("useChatSession — extraBody", () => {
  test("without extraBody the body has no sidekickContext key", async () => {
    renderHook(
      () =>
        useChatSession({
          agent: AGENT,
          initialSession: SESSION,
          initialMessages: [],
          beginLazyCreate: () => () => {},
        }),
      { wrapper: Wrapper },
    );

    const body = await sendThroughTransport({ disabledTools: [], approvedTools: [] });
    expect("sidekickContext" in body).toBe(false);
    expect(body).toEqual({
      disabledTools: [],
      approvedTools: [],
      message: MESSAGE,
      id: "chat-1",
      session: "session-1",
    });
  });

  test("with extraBody every send carries sidekickContext with the current route", async () => {
    renderHook(
      () => {
        const { getContext } = useSidekick();
        const extraBody = React.useCallback(
          () => ({ sidekickContext: getContext() }),
          [getContext],
        );
        return useChatSession({
          agent: AGENT,
          initialSession: SESSION,
          initialMessages: [],
          beginLazyCreate: () => () => {},
          extraBody,
        });
      },
      { wrapper: Wrapper },
    );

    const body = await sendThroughTransport({ disabledTools: [], approvedTools: [] });
    expect(body.sidekickContext).toEqual({ route: "/agents/agent-7", language: "de" });
    // The controller's own fields are untouched.
    expect(body.session).toBe("session-1");
    expect(body.message).toEqual(MESSAGE);

    // The automatic resend after an approval answer carries no body of its
    // own; it gets the context too.
    const resend = await sendThroughTransport();
    expect(resend.sidekickContext).toEqual({ route: "/agents/agent-7", language: "de" });
  });

  test("the context is read at send time: another entity on screen changes the next body", async () => {
    function Harness({ entity }: { entity: SidekickEntity }) {
      useSidekickPage(entity);
      const { getContext } = useSidekick();
      const extraBody = React.useCallback(
        () => ({ sidekickContext: getContext() }),
        [getContext],
      );
      useChatSession({
        agent: AGENT,
        initialSession: SESSION,
        initialMessages: [],
        beginLazyCreate: () => () => {},
        extraBody,
      });
      return null;
    }
    const first: SidekickEntity = { type: "agent", id: "agent-7", label: "Support" };
    const second: SidekickEntity = { type: "skill", id: "skill-3", label: "Invoices" };

    const view = render(
      <Wrapper>
        <Harness entity={first} />
      </Wrapper>,
    );
    const before = await sendThroughTransport();

    view.rerender(
      <Wrapper>
        <Harness entity={second} />
      </Wrapper>,
    );
    const after = await sendThroughTransport();

    expect(before.sidekickContext).toEqual({
      route: "/agents/agent-7",
      entity: first,
      language: "de",
    });
    expect(after.sidekickContext).toEqual({
      route: "/agents/agent-7",
      entity: second,
      language: "de",
    });
  });
});

describe("useChatSession — modelRequired", () => {
  const mount = (modelRequired?: boolean) =>
    renderHook(
      () =>
        useChatSession({
          agent: AGENT,
          initialSession: null,
          initialMessages: [],
          beginLazyCreate: () => () => {},
          modelRequired,
        }),
      { wrapper: Wrapper },
    );

  test("a required model is missing until an override is chosen", () => {
    const { result } = mount(true);
    expect(result.current.modelMissing).toBe(true);
    act(() => result.current.setModelOverride("claude-x"));
    expect(result.current.modelMissing).toBe(false);
    act(() => result.current.setModelOverride(null));
    expect(result.current.modelMissing).toBe(true);
  });

  test("without modelRequired nothing is missing", () => {
    const { result } = mount();
    expect(result.current.modelMissing).toBe(false);
  });
});

describe("useChatSession — a refused send", () => {
  const mount = () =>
    renderHook(
      () =>
        useChatSession({
          agent: AGENT,
          initialSession: SESSION,
          initialMessages: [],
          beginLazyCreate: () => () => {},
        }),
      { wrapper: Wrapper },
    );
  const onError = () =>
    (mockUseChat.mock.calls.at(-1)![0] as { onError: (err: Error) => void }).onError;

  test.each([
    ["400", "Choose a model for the Sidekick."],
    ["403", "You don't have access to the Sidekick."],
  ])("a %s route refusal shows its detail text", (_status, detail) => {
    const { result } = mount();
    // What the AI SDK transport throws for a non-ok response: the body text.
    act(() => onError()(new Error(JSON.stringify({ detail }))));
    expect(result.current.error).toBe(detail);
  });

  test("a `message` body still shows its message", () => {
    const { result } = mount();
    act(() => onError()(new Error(JSON.stringify({ message: "Model not allowed", code: "MODEL_FORBIDDEN" }))));
    expect(result.current.error).toBe("Model not allowed");
  });

  test("a JSON body with neither message nor detail is never shown raw", () => {
    const { result } = mount();
    const body = JSON.stringify({ error: "boom", code: 500 });
    act(() => onError()(new Error(body)));
    expect(result.current.error).toBe(de.chat.errors.unexpected);
    // The raw body stays reachable for the Details disclosure.
    expect(result.current.errorRaw).toBe(body);
  });

  test("a plain-text body shows as it is", () => {
    const { result } = mount();
    act(() => onError()(new Error("Something broke")));
    expect(result.current.error).toBe("Something broke");
  });
});
