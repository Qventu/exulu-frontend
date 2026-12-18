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
  usePathname: () => "/chat/a1/s1",
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("@apollo/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@apollo/client")>();
  return {
    ...actual,
    useApolloClient: () => ({ query: vi.fn() }),
    useMutation: vi.fn(() => [vi.fn(), { loading: false }]),
    useQuery: vi.fn(() => ({ data: undefined, loading: false, refetch: vi.fn() })),
  };
});

import de from "@/messages/de.json";
import algiSession from "@/lib/demo/fixtures/algi-session.json";
import { UserContext } from "@/app/(application)/authenticated";
import { MessageColumn } from "./message-column";

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
vi.stubGlobal("ResizeObserver", ResizeObserverStub);

afterEach(cleanup);

const ID = "123e4567-e89b-12d3-a456-426614174000";
const AGENT = { id: "a1", name: "Agent" } as never;

const messages = [
  { id: "u1", role: "user", parts: [{ type: "text", text: "hi" }] },
  {
    id: "m1", role: "assistant", metadata: {},
    parts: [{ type: "tool-bash", toolCallId: "t0", state: "output-available", input: { command: "ls" }, output: { result: "datei.txt" } }],
  },
  { id: "u2", role: "user", parts: [{ type: "text", text: "mach ein Projekt" }] },
  {
    id: "m2", role: "assistant", metadata: {},
    parts: [{ type: "tool-create_project", toolCallId: "t1", state: "output-available", input: { name: "A", files: [] }, output: { result: `Projekt angelegt: /projects/${ID}` } }],
  },
] as never[];

// Stable callbacks, as the real controller's are: a new function identity
// would rebuild the tool-card factories for a reason unrelated to the project.
const STABLE = {
  addToolApprovalResponse: vi.fn(),
  approveToolForChat: vi.fn(),
  regenerate: vi.fn(),
  setMessages: vi.fn(),
  addFileItem: vi.fn(),
  sendQuestionAnswer: vi.fn(),
  resumeAfterCredential: vi.fn(),
  claimChecks: {},
};
const controller = (project: string, conversation: unknown[] = messages) =>
  ({
    ...STABLE,
    agent: AGENT,
    messages: conversation,
    status: "ready",
    catchingUp: false,
    session: { id: "s1", project },
    writeAccess: true,
  }) as never;

const USER = { user: { id: 1, super_admin: true } };
const tree = (project: string, conversation: unknown[] = messages) => (
  <NextIntlClientProvider locale="de" messages={de}>
    <UserContext.Provider value={USER as never}>
      <MessageColumn controller={controller(project, conversation)} />
    </UserContext.Provider>
  </NextIntlClientProvider>
);

describe("MessageColumn: project link", () => {
  it("shows the link once the session has the created project, without remounting older tool cards", () => {
    const { rerender } = render(tree(""));
    const header = screen.getAllByText("Bash")[0]!;
    fireEvent.click(header);
    const card = header.closest("[data-state]") as HTMLElement;
    expect(card.getAttribute("data-state")).toBe("open");
    expect(screen.queryByRole("link", { name: "Projekt öffnen" })).toBeNull();

    rerender(tree(ID));

    expect(screen.getByRole("link", { name: "Projekt öffnen" }).getAttribute("href")).toBe(`/projects/${ID}`);
    expect(screen.getAllByText("Bash")[0]).toBe(header); // same DOM node: not remounted
    expect(header.closest("[data-state]")!.getAttribute("data-state")).toBe("open");
  });
});

it("keeps sign-in requests out of mixed tool traces", () => {
  render(tree("", [
    messages[0],
    {
      id: "m3", role: "assistant", metadata: {},
      parts: [
        { type: "tool-bash", toolCallId: "t2", state: "output-available", input: { command: "ls" }, output: { result: "datei.txt" } },
        { type: "tool-hubspot_read", toolCallId: "t3", state: "output-available", input: {}, output: { oauth: { authorizationUrl: "https://example.com/connect" } } },
      ],
    },
  ]));
  expect(screen.getByRole("button", { name: de.chat.credentials.oauthConnect })).toBeDefined();
  expect(screen.queryByRole("list", { name: de.chat.toolTrace.sequence })).toBeNull();
});

it("keeps both saved ALGI memory writes inspectable alongside the dedicated search cards", () => {
  const { container } = render(tree("", algiSession));
  const writes = algiSession.flatMap<{ type: string; output?: unknown }>(message => message.parts)
    .filter(part => part.type === "tool-Create_Agent_Memory_Memory_Item");
  const cards = screen.getAllByRole("button", { name: /Create Agent Memory Memory Item/ });
  expect(cards).toHaveLength(2);
  expect(container.querySelectorAll('[data-demo-id="chat-retrieval"]')).toHaveLength(2);
  cards.forEach((card, index) => {
    fireEvent.click(card);
    fireEvent.mouseDown(screen.getByRole("tab", { name: "JSON" }), { button: 0 });
    expect(JSON.parse(screen.getByRole("tabpanel").textContent!)).toEqual(writes[index].output);
    fireEvent.click(card);
  });
});

it("uses decoded results for the trace summary, rows and details across step boundaries", () => {
  const search = { search_results: [{ title: "Exulu", url: "https://example.com" }] };
  const failed = { stdout: "", stderr: "missing file", exitCode: 1 };
  render(tree("", [
    messages[0],
    {
      id: "m5", role: "assistant", metadata: {},
      parts: [
        { type: "tool-Internet_Search", toolCallId: "t5", state: "output-available", input: { query: "Exulu" }, output: { result: JSON.stringify(search) } },
        { type: "step-start" },
        { type: "tool-bash", toolCallId: "t6", state: "output-available", input: { command: "cat missing" }, output: failed },
        { type: "step-start" },
        { type: "tool-Hubspot_read", toolCallId: "t7", state: "output-available", input: { tool: "search_crm_objects" }, output: { result: JSON.stringify({ error: "timeout" }) } },
      ],
    },
  ]));
  fireEvent.click(screen.getByText("2 fehlgeschlagen"));
  expect(screen.getByRole("button", { name: /Internet Search.*1 Ergebnis/ })).toBeDefined();
  expect(screen.getByRole("button", { name: /Hubspot read.*search_crm_objects.*Fehler/ })).toBeDefined();
  fireEvent.click(screen.getByRole("button", { name: /Bash.*Fehler/ }));
  expect(screen.getByRole("tabpanel").textContent).toContain("missing file");
  expect(screen.getByRole("tabpanel").textContent).toContain("Exit-Code 1");
});

it("replaces preliminary progress with the final output of the same call", () => {
  const turn = (preliminary: boolean, output: unknown) => tree("", [
    messages[0],
    {
      id: "m4", role: "assistant", metadata: {},
      parts: [{ type: "tool-export", toolCallId: "t4", state: "output-available", input: {}, preliminary, output }],
    },
  ]);
  const { rerender } = render(turn(true, { status: "progress", done: 1, total: 3 }));
  expect(screen.getByRole("progressbar")).toBeDefined();
  rerender(turn(false, { result: [{ name: "Projekt" }] }));
  expect(screen.queryByRole("progressbar")).toBeNull();
  expect(screen.getByRole("button", { name: /Export.*1 Ergebnis.*Abgeschlossen/ })).toBeDefined();
});
