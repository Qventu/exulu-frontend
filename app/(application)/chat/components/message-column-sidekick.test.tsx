// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";

// The column reads the connector list when it mounts; these tests are not about it.
vi.mock("@/lib/connectors", async (orig) => ({
  ...(await orig<typeof import("@/lib/connectors")>()),
  useConnectors: () => ({ list: [], status: "ready" }),
}));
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
    // The skill card's access control (RBACControl) asks for the client.
    useApolloClient: vi.fn(() => ({ query: vi.fn() })),
  };
});

import { UserContext } from "@/app/(application)/authenticated";
import { ConfigContext, type ConfigContextType } from "@/components/shell/config-context";
import { resetChangeTracking } from "@/lib/sidekick/change-tracking";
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

describe("MessageColumn: artifact screenshots", () => {
  const part = {
    type: "tool-sidekick_artifact_screenshot",
    toolCallId: "capture",
    input: { filename: "report.html", sampleResponses: ["private fixture"] },
    state: "input-available",
  };
  const output = {
    attached: true, thumbnail: "data:image/jpeg;base64,/9j/AAAA",
    width: 1200, height: 800, browser: "firefox", result: "Inspect this image",
  };
  const view = (parts: unknown[], status = "ready") => (
    <NextIntlClientProvider locale="en" messages={en}>
      <UserContext.Provider value={USER as never}>
        <ChatShellContext.Provider value={{ sidekickSurface: true } as ChatShellContextValue}>
          <MessageColumn controller={{
            ...(controller as object), status,
            messages: [{ id: "m1", role: "assistant", metadata: {}, parts }],
          } as never} />
        </ChatShellContext.Provider>
      </UserContext.Provider>
    </NextIntlClientProvider>
  );

  it("shows a progress line, then a thumbnail and an accessible viewer", () => {
    const { rerender } = render(view([part], "streaming"));
    expect(screen.getByText("Taking screenshot…")).toBeTruthy();
    rerender(view([{ ...part, state: "output-available", output }]));
    expect(screen.queryByText("Taking screenshot…")).toBeNull();
    expect(screen.getByText("1200 × 800 · Firefox")).toBeTruthy();
    expect(screen.queryByText(/private fixture|Inspect this image/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Enlarge screenshot of report.html/ }));
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(screen.getByAltText("Screenshot of report.html").getAttribute("src")).toBe(output.thumbnail);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("keeps typed and dynamic captures visible across steps and on replay", () => {
    const first = { ...part, state: "output-available", output };
    render(view([
      first, { ...first, toolCallId: "two" }, { type: "step-start" },
      { ...first, toolCallId: "three", type: "dynamic-tool", toolName: "sidekick_artifact_screenshot",
        output: JSON.stringify({ ...output, browser: "chromium" }) },
      { type: "tool-readFile", toolCallId: "file", state: "output-available", input: {}, output: {} },
    ]));
    expect(screen.getAllByRole("button", { name: /Enlarge screenshot/ })).toHaveLength(3);
    expect(screen.getByText("1200 × 800 · Chromium")).toBeTruthy();
  });

  it("stops progress on interruption and handles failed or missing previews", () => {
    const { rerender } = render(view([part]));
    expect(screen.getByText("Screenshot interrupted.")).toBeTruthy();
    rerender(view([{ ...part, state: "output-available", output: { result: "No browser installed" } }]));
    expect(screen.getByText("No browser installed")).toBeTruthy();
    rerender(view([{ ...part, toolCallId: "another-capture", state: "output-available", output: { ...output, thumbnail: "https://example.org/track.jpg" } }]));
    expect(screen.getByText("Screenshot taken. Preview unavailable.")).toBeTruthy();
    expect(document.querySelector('img[src*="track.jpg"]')).toBeNull();
  });
});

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

describe("MessageColumn: Sidekick eval and routine parts", () => {
  const routineRun = (id: string) => ({
    type: "tool-sidekick_routine_run",
    toolCallId: id,
    state: "approval-requested",
    input: { routineId: `r-${id}` },
    approval: { id: `ap-${id}` },
  });
  const withParts = (parts: unknown[]) =>
    ({
      ...(controller as object),
      messages: [
        { id: "u1", role: "user", parts: [{ type: "text", text: "run them" }] },
        { id: "m1", role: "assistant", metadata: {}, parts },
      ],
    }) as never;
  const opColumn = (shell: Partial<ChatShellContextValue> | null) => (
    <NextIntlClientProvider locale="en" messages={en}>
      <UserContext.Provider value={USER as never}>
        <ChatShellContext.Provider value={shell as ChatShellContextValue | null}>
          <MessageColumn controller={withParts([routineRun("c1"), routineRun("c2")])} />
        </ChatShellContext.Provider>
      </UserContext.Provider>
    </NextIntlClientProvider>
  );

  it("in the Sidekick panel, two op calls in a row each get their own card", () => {
    render(opColumn({ sidekickSurface: true }));
    expect(screen.getByText("Run “r-c1” now?")).toBeTruthy();
    expect(screen.getByText("Run “r-c2” now?")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Allow" })).toHaveLength(2);
    expect(screen.queryByText("Allow for this chat")).toBeNull();
  });

  it("outside the panel, an op part falls back to the generic rendering", () => {
    render(opColumn(null));
    expect(screen.queryByText("Run “r-c1” now?")).toBeNull();
    expect(screen.queryByRole("button", { name: "Allow" })).toBeNull();
    expect(screen.getAllByText("Run sidekick routine run?").length).toBeGreaterThan(0);
  });
});

describe("MessageColumn: the Sidekick's secure key card", () => {
  const secret = (id: string) => ({
    type: "tool-sidekick_request_secret",
    toolCallId: id,
    state: "approval-requested",
    input: { purpose: `Purpose ${id}`, suggested_name: "SEARCH_KEY" },
    approval: { id: `ap-${id}` },
  });
  const secretColumn = (shell: Partial<ChatShellContextValue> | null) => (
    <NextIntlClientProvider locale="en" messages={en}>
      <UserContext.Provider value={USER as never}>
        <ConfigContext.Provider value={{ backend: "http://backend" } as ConfigContextType}>
          <ChatShellContext.Provider value={shell as ChatShellContextValue | null}>
            <MessageColumn
              controller={
                {
                  ...(controller as object),
                  messages: [
                    { id: "u1", role: "user", parts: [{ type: "text", text: "set up search" }] },
                    { id: "m1", role: "assistant", metadata: {}, parts: [secret("c1"), secret("c2")] },
                  ],
                } as never
              }
            />
          </ChatShellContext.Provider>
        </ConfigContext.Provider>
      </UserContext.Provider>
    </NextIntlClientProvider>
  );

  it("in the Sidekick panel, two key requests in a row each get their own form", () => {
    render(secretColumn({ sidekickSurface: true }));
    expect(screen.getAllByText("The Sidekick needs a key")).toHaveLength(2);
    expect(screen.getAllByLabelText("Key")).toHaveLength(2);
    expect(screen.queryByText("Allow for this chat")).toBeNull();
  });

  it("outside the panel, no form is rendered", () => {
    render(secretColumn(null));
    expect(screen.queryByLabelText("Key")).toBeNull();
  });
});

describe("MessageColumn: a Sidekick run follows its streaming message", () => {
  const evalRun = (state: string, extra: Record<string, unknown> = {}) => ({
    type: "tool-sidekick_eval_run",
    toolCallId: "run-1",
    state,
    input: { evalSetId: "s1", agentId: "a1" },
    approval: { id: "ap-run-1", ...(state === "approval-requested" ? {} : { approved: true }) },
    ...extra,
  });
  const working = evalRun("output-available", {
    preliminary: true,
    output: { type: "sidekick_eval_progress", evalRunId: "e1", evalSetId: "s1", total: 1, done: 0, cases: [{ id: "c1", name: "Late refund", state: "running" }] },
  });
  const withMessages = (msgs: unknown[], status: string) => ({ ...(controller as object), messages: msgs, status }) as never;
  const runColumn = (ctl: never) => (
    <NextIntlClientProvider locale="en" messages={en}>
      <UserContext.Provider value={USER as never}>
        <ChatShellContext.Provider value={{ sidekickSurface: true } as ChatShellContextValue}>
          <MessageColumn controller={ctl} />
        </ChatShellContext.Provider>
      </UserContext.Provider>
    </NextIntlClientProvider>
  );
  const ask = { id: "u1", role: "user", parts: [{ type: "text", text: "run the tests" }] };

  it("runs while its message streams; is interrupted when a newer message streams instead", () => {
    resetChangeTracking();
    const { rerender } = render(runColumn(withMessages([ask, { id: "m1", role: "assistant", metadata: {}, parts: [evalRun("approval-requested")] }], "ready")));
    rerender(runColumn(withMessages([ask, { id: "m1", role: "assistant", metadata: {}, parts: [working] }], "streaming")));
    expect(screen.getByRole("img", { name: "Running" })).toBeTruthy();
    expect(screen.queryByText("Interrupted")).toBeNull();
    rerender(
      runColumn(
        withMessages(
          [
            ask,
            { id: "m1", role: "assistant", metadata: {}, parts: [working] },
            { id: "u2", role: "user", parts: [{ type: "text", text: "what now?" }] },
            { id: "m2", role: "assistant", metadata: {}, parts: [{ type: "text", text: "Let me see" }] },
          ],
          "streaming",
        ),
      ),
    );
    expect(screen.getByText("Interrupted")).toBeTruthy();
    expect(screen.queryByRole("img", { name: "Running" })).toBeNull();
  });
});

describe("MessageColumn: skill-authoring parts are never grouped", () => {
  const skillPart = (id: string, extra: Record<string, unknown> = {}) => ({
    type: "tool-skill_create",
    toolCallId: id,
    state: "approval-requested",
    input: { name: `Skill ${id}`, description: `About ${id}`, files: [] },
    approval: { id: `ap-${id}` },
    ...extra,
  });
  const withParts = (parts: unknown[]) =>
    ({
      ...(controller as object),
      messages: [
        { id: "u1", role: "user", parts: [{ type: "text", text: "save it" }] },
        { id: "m1", role: "assistant", metadata: {}, parts },
      ],
    }) as never;
  const skillColumn = (parts: unknown[]) => (
    <NextIntlClientProvider locale="en" messages={en}>
      <UserContext.Provider value={USER as never}>
        <ChatShellContext.Provider value={null}>
          <MessageColumn controller={withParts(parts)} />
        </ChatShellContext.Provider>
      </UserContext.Provider>
    </NextIntlClientProvider>
  );

  it("two pending skill calls in a row each keep their own consent card", () => {
    render(skillColumn([skillPart("c1"), skillPart("c2")]));
    expect(screen.getAllByRole("button", { name: "Create skill" })).toHaveLength(2);
    expect(screen.getAllByRole("button", { name: "Don't create" })).toHaveLength(2);
  });

  it("finished skill calls in a row each keep their “Open skill” button", () => {
    const done = (id: string) =>
      skillPart(id, {
        state: "output-available",
        approval: { id: `ap-${id}`, approved: true },
        output: { type: "skill_created", skillId: `sk-${id}`, name: `Skill ${id}`, version: 1, rights_mode: "private" },
      });
    render(skillColumn([done("c1"), done("c2")]));
    const links = screen.getAllByRole("link", { name: "Open skill" });
    expect(links.map((l) => l.getAttribute("href"))).toEqual(["/skills/sk-c1", "/skills/sk-c2"]);
  });
});
