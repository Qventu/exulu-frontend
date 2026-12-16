// @vitest-environment jsdom
/**
 * The Sidekick's top-bar button and panel host.
 *
 * What is real: the provider, the top bar, the panel host, the `SidePanel`
 * primitive and the shared `HistoryRail` (mounted for real so the tests prove
 * the panel's alternate `ChatShellContext` is complete and that picking a
 * session from it does not navigate). What is stubbed:
 *
 * - `SessionScreen`. It instantiates the whole chat controller (the AI SDK
 *   transport, uploads, Apollo mutations); what this host owns is the props
 *   it hands it and how it follows the controller it gets back through
 *   `onController`, so the stub records the props and hands up a controller
 *   whose `session` a test can move (standing in for the lazy create). The
 *   real screen is covered by the chat feature's own tests.
 * - Apollo's hooks: the agent lookup and the client the panel loads a
 *   session through, so each test decides what the backend returns.
 * - The rail's list hooks, as in agent-panel.test.tsx.
 */
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import * as React from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { UserContext } from "@/app/(application)/authenticated";
import { GET_AGENT_BY_ID } from "@/app/(application)/chat/queries";
import {
  ConfigContext,
  type ConfigContextType,
} from "@/components/shell/config-context";
import { LanguageProvider } from "@/components/shell/language-provider";
import { TopBar } from "@/components/shell/top-bar";
import { SidebarProvider } from "@/components/ui/sidebar";
import enMessages from "@/messages/en.json";

import { SidekickPanel } from "./sidekick-panel";
import { SidekickProvider, useSidekick, useSidekickPage } from "./sidekick-provider";
import type { SidekickEntity } from "@/lib/sidekick/types";

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
// The rail's agent switcher pulls in the Lottie player, which throws under jsdom.
vi.mock("@/components/lottie", () => ({ default: () => null }));

const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => router,
  usePathname: () => "/agents/agent-7",
  useSearchParams: () => new URLSearchParams(""),
}));

const SIDEKICK_ID = "51dec1c0-0000-4000-8000-000000000001";
const AGENT = { id: SIDEKICK_ID, name: "Sidekick", slug: "/agents", type: "agent" };
const sessionRow = (id: string, title: string, agent = SIDEKICK_ID) => ({
  id,
  title,
  agent,
  createdAt: "2026-12-16T10:00:00.000Z",
  updatedAt: "2026-12-16T10:00:00.000Z",
  created_by: 1,
  rights_mode: "private",
  session_items: [],
});

const backend = vi.hoisted(() => ({
  /** What `agentById` returns; null = the agent query comes back empty. */
  agent: null as unknown,
  /** Set = the agent lookup failed (network/GraphQL), rather than came back empty. */
  agentError: null as null | Error,
  refetch: vi.fn(),
  sessions: {} as Record<string, unknown>,
  query: vi.fn(),
}));

vi.mock("@apollo/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@apollo/client")>();
  return {
    ...actual,
    useQuery: (query: unknown, options?: { skip?: boolean }) => {
      if (query === GET_AGENT_BY_ID) {
        if (options?.skip) return { data: undefined, loading: false, called: false };
        if (backend.agentError) {
          return {
            data: undefined,
            loading: false,
            called: true,
            error: backend.agentError,
            refetch: backend.refetch,
          };
        }
        return {
          data: { agentById: backend.agent },
          loading: false,
          called: true,
          refetch: backend.refetch,
        };
      }
      return { data: undefined, loading: false, called: true, refetch: vi.fn() };
    },
    useMutation: () => [vi.fn(), { loading: false }],
    useApolloClient: () => ({ query: backend.query }),
  };
});

const RAIL_SESSIONS = vi.hoisted(() => ({
  list: [] as unknown[],
  /** The arguments each useChatSessions call got (the rail's list query). */
  calls: [] as Array<{ agentId: string }>,
}));
vi.mock("@/app/(application)/chat/use-session-owners", () => ({
  useSessionOwners: () => ({}),
}));
vi.mock("@/app/(application)/chat/hooks", () => ({
  useChatSessions: (args: { agentId: string }) => (RAIL_SESSIONS.calls.push(args), {
    sessions: RAIL_SESSIONS.list,
    itemCount: RAIL_SESSIONS.list.length,
    loading: false,
    initialLoading: false,
    ownerNames: {},
    refetch: () => {},
  }),
  useSessionMutations: () => ({
    createNamedSession: vi.fn(),
    renameSession: vi.fn(),
    deleteSession: vi.fn(),
    deleteSessions: vi.fn(),
    creating: false,
    renaming: false,
    deleting: false,
  }),
}));

type StubMount = {
  initialSessionId: string | null;
  messages: number;
  sessionPath: string;
  compact: boolean;
  /** The latest props, as the screen received them. */
  props: {
    extraBody?: () => Record<string, unknown>;
    modelRequired?: boolean;
  };
  /** Stand-in for the lazy create: give the controller a session. */
  create: (id: string) => void;
  /** Move the controller's transport state (status, messages, catchingUp). */
  set: (patch: Record<string, unknown>) => void;
  /** How often the screen rendered. */
  renders: number;
};
const mounts = vi.hoisted(() => ({ list: [] as StubMount[] }));

vi.mock("@/app/(application)/chat/components/session-screen", async () => {
  const { useChatShell } = await import(
    "@/app/(application)/chat/components/chat-shell"
  );
  type Props = {
    initialSession: { id: string } | null;
    initialMessages: unknown[];
    sessionPath?: (id: string) => string;
    onController?: (controller: unknown) => void;
    compact?: boolean;
    extraBody?: () => Record<string, unknown>;
    modelRequired?: boolean;
    aboveComposer?: (controller: never) => React.ReactNode;
  };
  const Inner = (props: Props) => {
    const [, rerender] = React.useState(0);
    const propsRef = React.useRef(props);
    const [state] = React.useState(() => {
      const controller = {
        session: props.initialSession,
        status: "ready",
        messages: [] as unknown[],
        catchingUp: false,
        modelOverride: null,
        setModelOverride: () => {},
      };
      const record: StubMount = {
        initialSessionId: props.initialSession?.id ?? null,
        messages: props.initialMessages.length,
        sessionPath: props.sessionPath?.("created-1") ?? "(none)",
        compact: !!props.compact,
        get props() {
          return propsRef.current;
        },
        create: (id: string) => {
          controller.session = { id };
          rerender((n) => n + 1);
        },
        set: (patch: Record<string, unknown>) => {
          Object.assign(controller, patch);
          rerender((n) => n + 1);
        },
        renders: 0,
      };
      mounts.list.push(record);
      return { controller, record };
    });
    state.record.renders += 1;
    React.useEffect(() => {
      propsRef.current = props;
      // A fresh object each render, as useChatSession returns one.
      props.onController?.({ ...state.controller });
    });
    return (
      <div
        data-testid="session-screen"
        data-initial-session={props.initialSession?.id ?? "(none)"}
      >
        {props.aboveComposer?.(state.controller as never)}
      </div>
    );
  };
  return {
    SessionScreen: (props: Props) => {
      const shell = useChatShell();
      return <Inner key={shell.newChatNonce} {...props} />;
    },
  };
});

const CONFIG = {
  backend: "http://backend",
  sidekick: { enabled: true, recommendedModel: null, agentId: SIDEKICK_ID },
} as unknown as ConfigContextType;

const ADMIN = {
  id: 1,
  email: "admin@example.com",
  super_admin: true,
  role: { id: "r", name: "admin", agents: "write" },
};

/** Exposes the provider for assertions and for driving it from outside. */
const probe = vi.hoisted(() => ({ current: null as null | ReturnType<typeof useSidekick> }));
function Probe() {
  const sidekick = useSidekick();
  React.useEffect(() => {
    probe.current = sidekick;
  });
  return null;
}

function App({
  config = CONFIG,
  children,
}: {
  config?: ConfigContextType;
  children?: React.ReactNode;
}) {
  return (
    <LanguageProvider initialLocale="en" initialMessages={enMessages}>
      <ConfigContext.Provider value={config}>
        <UserContext.Provider value={{ user: ADMIN }}>
          <SidekickProvider user={ADMIN}>
            <SidebarProvider>
              <TopBar user={ADMIN} />
              <SidekickPanel />
              <Probe />
              {children}
            </SidebarProvider>
          </SidekickProvider>
        </UserContext.Provider>
      </ConfigContext.Provider>
    </LanguageProvider>
  );
}

const sidekickButton = () =>
  screen.queryByRole("button", { name: "Sidekick" });

beforeEach(() => {
  backend.agent = AGENT;
  backend.agentError = null;
  backend.refetch.mockReset();
  backend.sessions = {};
  backend.query.mockReset();
  backend.query.mockImplementation(
    async ({ variables }: { variables: { id?: string; filters?: unknown } }) => {
      if (variables.id !== undefined) {
        return { data: { agent_sessionById: backend.sessions[variables.id] ?? null } };
      }
      return {
        data: {
          agent_messagesPagination: {
            items: [
              { content: JSON.stringify({ id: "m2", role: "assistant", parts: [] }) },
              { content: JSON.stringify({ id: "m1", role: "user", parts: [] }) },
            ],
          },
        },
      };
    },
  );
  RAIL_SESSIONS.list = [];
  RAIL_SESSIONS.calls.length = 0;
  mounts.list.length = 0;
  router.push.mockClear();
  // Docked layout: SidePanel's `≥ lg` query matches.
  window.matchMedia = ((query: string) => ({
    matches: true,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    onchange: null,
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
  window.history.replaceState(null, "", "/agents/agent-7?tab=tools");
});

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  vi.restoreAllMocks();
});

describe("Sidekick button", () => {
  test("is absent when the Sidekick is not available", () => {
    const disabled = {
      ...CONFIG,
      sidekick: { enabled: false, recommendedModel: null, agentId: SIDEKICK_ID },
    } as unknown as ConfigContextType;
    render(<App config={disabled} />);
    expect(sidekickButton()).toBeNull();
  });

  test("is absent when the agent query comes back empty", () => {
    backend.agent = null;
    render(<App />);
    expect(sidekickButton()).toBeNull();
  });

  test("stays after a failed agent lookup, and the next open retries it", () => {
    backend.agentError = new Error("Failed to fetch");
    render(<App />);
    const button = sidekickButton();
    expect(button).not.toBeNull();
    expect(backend.refetch).not.toHaveBeenCalled();

    fireEvent.click(button!);
    expect(backend.refetch).toHaveBeenCalledTimes(1);
    expect(screen.getByText("The Sidekick couldn't be loaded")).toBeTruthy();
    expect(screen.queryByText("The Sidekick isn't available")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(backend.refetch).toHaveBeenCalledTimes(2);

    // Closed and opened again: one more automatic retry.
    fireEvent.click(sidekickButton()!);
    fireEvent.click(sidekickButton()!);
    expect(backend.refetch).toHaveBeenCalledTimes(3);
  });

  test("is present when available, and opens and closes the panel", () => {
    render(<App />);
    const button = sidekickButton();
    expect(button).not.toBeNull();
    // One fixed name; the state is aria-expanded on the panel it controls.
    expect(button!.getAttribute("aria-pressed")).toBeNull();
    expect(button!.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByTestId("session-screen")).toBeNull();

    fireEvent.click(button!);
    expect(screen.getByTestId("session-screen")).toBeTruthy();
    const opened = sidekickButton()!;
    expect(opened.getAttribute("aria-expanded")).toBe("true");
    const panel = document.getElementById(opened.getAttribute("aria-controls")!);
    expect(panel).toBe(screen.getByRole("complementary", { name: "Sidekick" }));

    fireEvent.click(sidekickButton()!);
    expect(screen.queryByTestId("session-screen")).toBeNull();
  });
});

describe("Sidekick panel", () => {
  test("hosts the chat in a narrow column that keeps the page's URL", () => {
    render(<App />);
    fireEvent.click(sidekickButton()!);
    expect(mounts.list).toHaveLength(1);
    expect(mounts.list[0].initialSessionId).toBeNull();
    expect(mounts.list[0].compact).toBe(true);
    // The lazy create's replaceState lands on the page the user is on.
    expect(mounts.list[0].sessionPath).toBe("/agents/agent-7?tab=tools");
    expect(screen.getByRole("complementary", { name: "Sidekick" })).toBeTruthy();
  });

  test("a restored open panel with no agent says it is not available", () => {
    backend.agent = null;
    window.localStorage.setItem("exulu.sidekick.open.1", "true");
    render(<App />);
    expect(screen.getByText("The Sidekick isn't available")).toBeTruthy();
    expect(screen.queryByTestId("session-screen")).toBeNull();
  });

  test("picking a session in the rail loads it into the panel without navigating", async () => {
    RAIL_SESSIONS.list = [sessionRow("s-2", "Build a support agent")];
    backend.sessions["s-2"] = sessionRow("s-2", "Build a support agent");
    render(<App />);
    fireEvent.click(sidekickButton()!);

    const row = screen.getAllByRole("link", { name: /Build a support agent/, hidden: true })[0];
    // Still a real link (a new tab opens the full chat), but a plain click
    // is taken over: the event is cancelled and nothing is pushed.
    expect(row.getAttribute("href")).toBe(`/chat/${SIDEKICK_ID}/s-2`);
    expect(fireEvent.click(row)).toBe(false);

    expect(router.push).not.toHaveBeenCalled();
    expect(probe.current!.sessionId).toBe("s-2");
    await waitFor(() =>
      expect(screen.getByTestId("session-screen").getAttribute("data-initial-session")).toBe("s-2"),
    );
    const latest = mounts.list.at(-1)!;
    expect(latest.initialSessionId).toBe("s-2");
    expect(latest.messages).toBe(2);
    expect(window.location.pathname).toBe("/agents/agent-7");
  });

  test("a session the screen created is adopted, not reloaded", async () => {
    render(<App />);
    fireEvent.click(sidekickButton()!);
    expect(mounts.list).toHaveLength(1);

    act(() => mounts.list[0].create("created-1"));

    expect(probe.current!.sessionId).toBe("created-1");
    expect(backend.query).not.toHaveBeenCalled();
    // Same screen: no remount mid-stream.
    expect(mounts.list).toHaveLength(1);
    expect(window.localStorage.getItem("exulu.sidekick.session.1")).toBe("created-1");
  });

  test("a stored session that is gone, or not the Sidekick's, starts fresh", async () => {
    backend.sessions["other"] = sessionRow("other", "Someone else's agent", "agent-x");
    window.localStorage.setItem("exulu.sidekick.open.1", "true");
    window.localStorage.setItem("exulu.sidekick.session.1", "other");
    render(<App />);
    await waitFor(() => expect(probe.current!.sessionId).toBeNull());
    expect(screen.getByTestId("session-screen").getAttribute("data-initial-session")).toBe("(none)");
  });

  test("a failed load keeps the stored session and offers a retry", async () => {
    backend.sessions["s-2"] = sessionRow("s-2", "Build a support agent");
    const realQuery = backend.query.getMockImplementation()!;
    backend.query.mockImplementation(async () => {
      throw new Error("Failed to fetch");
    });
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    window.localStorage.setItem("exulu.sidekick.open.1", "true");
    window.localStorage.setItem("exulu.sidekick.session.1", "s-2");
    render(<App />);

    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.getByText("This Sidekick conversation couldn't be opened.")).toBeTruthy();
    expect(probe.current!.sessionId).toBe("s-2");
    expect(window.localStorage.getItem("exulu.sidekick.session.1")).toBe("s-2");
    expect(consoleError).toHaveBeenCalled();

    backend.query.mockImplementation(realQuery);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() =>
      expect(screen.getByTestId("session-screen").getAttribute("data-initial-session")).toBe("s-2"),
    );
    expect(screen.queryByRole("alert")).toBeNull();
  });

  test("a GraphQL error on the messages is a failed load, not an empty conversation", async () => {
    backend.sessions["s-2"] = sessionRow("s-2", "Build a support agent");
    backend.query.mockImplementation(
      async ({ variables }: { variables: { id?: string } }) =>
        variables.id !== undefined
          ? { data: { agent_sessionById: backend.sessions[variables.id] } }
          : { data: null, errors: [{ message: "messages resolver failed" }] },
    );
    vi.spyOn(console, "error").mockImplementation(() => {});
    window.localStorage.setItem("exulu.sidekick.open.1", "true");
    window.localStorage.setItem("exulu.sidekick.session.1", "s-2");
    render(<App />);

    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.getByTestId("session-screen").getAttribute("data-initial-session")).toBe("(none)");
    expect(probe.current!.sessionId).toBe("s-2");
  });

  test("New chat resets the panel without navigating", async () => {
    RAIL_SESSIONS.list = [sessionRow("s-2", "Build a support agent")];
    backend.sessions["s-2"] = sessionRow("s-2", "Build a support agent");
    window.localStorage.setItem("exulu.sidekick.open.1", "true");
    window.localStorage.setItem("exulu.sidekick.session.1", "s-2");
    render(<App />);
    await waitFor(() =>
      expect(screen.getByTestId("session-screen").getAttribute("data-initial-session")).toBe("s-2"),
    );

    const newChat = screen.getAllByRole("link", { name: /new chat/i, hidden: true })[0];
    expect(fireEvent.click(newChat)).toBe(false);

    expect(router.push).not.toHaveBeenCalled();
    expect(probe.current!.sessionId).toBeNull();
    expect(screen.getByTestId("session-screen").getAttribute("data-initial-session")).toBe("(none)");
  });
});

describe("Sidekick panel — start and screen context", () => {
  test("shows the model and language choice in the conversation", () => {
    render(<App />);
    fireEvent.click(sidekickButton()!);
    expect(screen.getByRole("heading", { name: "Before you start" })).toBeTruthy();
    expect(screen.getByRole("combobox", { name: "Model" })).toBeTruthy();
    expect(screen.getByRole("combobox", { name: "Language" })).toBeTruthy();
  });

  test("requires a model only when the instance recommends none", () => {
    const { unmount } = render(<App />);
    fireEvent.click(sidekickButton()!);
    expect(mounts.list.at(-1)!.props.modelRequired).toBe(true);
    unmount();

    const recommended = {
      ...CONFIG,
      sidekick: { enabled: true, recommendedModel: "claude-x", agentId: SIDEKICK_ID },
    } as unknown as ConfigContextType;
    render(<App config={recommended} />);
    expect(mounts.list.at(-1)!.props.modelRequired).toBe(false);
  });

  test("extraBody sends the screen as it is at send time, not as it was at mount", () => {
    function Page({ entity }: { entity: SidekickEntity }) {
      useSidekickPage(entity);
      return null;
    }
    const first: SidekickEntity = { type: "agent", id: "agent-7", label: "Support" };
    const second: SidekickEntity = { type: "skill", id: "skill-3", label: "Invoices" };
    const view = render(
      <App>
        <Page entity={first} />
      </App>,
    );
    fireEvent.click(sidekickButton()!);
    const screenProps = () => mounts.list.at(-1)!.props;
    const extraBody = screenProps().extraBody!;
    expect(extraBody()).toEqual({
      sidekickContext: { route: "/agents/agent-7", entity: first, language: "en" },
    });

    view.rerender(
      <App>
        <Page entity={second} />
      </App>,
    );
    // The same function the screen got at mount (stable: SessionScreen is
    // memoized), now reporting the new screen.
    expect(screenProps().extraBody).toBe(extraBody);
    expect(extraBody()).toEqual({
      sidekickContext: { route: "/agents/agent-7", entity: second, language: "en" },
    });
  });
});

describe("Sidekick panel — history and working edge", () => {
  const edge = () =>
    document.querySelector<HTMLElement>('[data-slot="sidekick-working-edge"]')!;
  const statusLine = () =>
    edge().querySelector<HTMLElement>("[data-status-line]")!.textContent;
  const openPanel = () => {
    render(<App />);
    fireEvent.click(sidekickButton()!);
  };
  const runningTool = (name: string, state = "input-available") => [
    { id: "u", role: "user", parts: [{ type: "text", text: "hi" }] },
    {
      id: "a",
      role: "assistant",
      parts: [{ type: `tool-${name}`, toolCallId: "t1", state, input: {} }],
    },
  ];

  test("the panel's history lists only the Sidekick's own sessions", () => {
    openPanel();
    expect(RAIL_SESSIONS.calls.length).toBeGreaterThan(0);
    for (const call of RAIL_SESSIONS.calls) expect(call.agentId).toBe(SIDEKICK_ID);
  });

  test("the edge shows only while a turn runs, with what the Sidekick is doing", () => {
    openPanel();
    const mount = mounts.list[0];
    expect(edge().hasAttribute("data-working")).toBe(false);
    expect(statusLine()).toBe("");

    act(() => mount.set({ status: "submitted" }));
    expect(edge().getAttribute("data-working")).toBe("true");
    expect(statusLine()).toBe("Thinking…");

    act(() => mount.set({ status: "streaming", messages: runningTool("sidekick_agent_update") }));
    expect(edge().getAttribute("data-working")).toBe("true");
    expect(statusLine()).toBe("Preparing a change…");

    act(() =>
      mount.set({
        status: "ready",
        messages: runningTool("sidekick_agent_update", "approval-requested"),
      }),
    );
    expect(edge().hasAttribute("data-working")).toBe(false);
    expect(statusLine()).toBe("Waiting for your approval");

    act(() => mount.set({ status: "ready", messages: [] }));
    expect(edge().hasAttribute("data-working")).toBe(false);
    expect(statusLine()).toBe("");
  });

  test("streaming tokens do not re-render the panel once the status is shown", () => {
    openPanel();
    const mount = mounts.list[0];
    act(() => mount.set({ status: "streaming", messages: runningTool("sidekick_read") }));
    const before = RAIL_SESSIONS.calls.length;
    for (let i = 0; i < 5; i++) {
      act(() => mount.set({ messages: runningTool("sidekick_read") }));
    }
    // The rail renders with the panel: a token that changes nothing on the
    // edge must not re-render the host around the conversation.
    expect(RAIL_SESSIONS.calls.length).toBe(before);
    expect(mounts.list).toHaveLength(1);
  });
});
