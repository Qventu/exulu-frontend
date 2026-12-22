// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ list: [] as unknown, status: "ready" as string }));
vi.mock("@/lib/connectors", async (orig) => ({
  ...(await orig<typeof import("@/lib/connectors")>()),
  useConnectors: () => ({ list: mocks.list, status: mocks.status }),
}));

import { parseConnectorsResponse } from "@/lib/connectors";
import en from "@/messages/en.json";
import de from "@/messages/de.json";

import { ToolsSection } from "./tools";

const ID1 = "11111111-1111-4111-8111-111111111111";
const ID2 = "9f8e7d6c-2222-4222-8222-222222222222";
const refs = { tools: [], toolsLoading: false, skills: [], variables: [], contexts: [] } as any;

const connectorRow = (id: string, tools = "list_issues,create_issue") => ({
  id,
  type: "connector",
  name: "connector",
  config: tools ? [{ name: "tools", type: "string", value: tools }] : [],
});
const bash = { id: "bash", type: "function", name: "bash", config: [] };

let saved: any[] = [];
function Harness({ initial }: { initial: any[] }) {
  const [tools, setTools] = React.useState<any[]>(initial);
  React.useEffect(() => {
    saved = tools;
  }, [tools]);
  return <ToolsSection agent={{} as any} refs={refs} editor={{ tools, skills: [], setTools, setSkills: vi.fn() } as any} />;
}
const mount = (initial: any[], locale: "en" | "de" = "en") =>
  render(
    <NextIntlClientProvider locale={locale} messages={locale === "de" ? de : en}>
      <Harness initial={initial} />
    </NextIntlClientProvider>,
  );

const tracker = (over: Record<string, unknown> = {}) => ({
  id: ID1,
  name: "tracker",
  description: "Issues of the support team",
  ready: true,
  connected: true,
  tools: [
    { toolName: "tracker_list_issues", name: "list_issues", description: "Lists issues", changesData: false },
    { toolName: "tracker_create_issue", name: "create_issue", description: "Creates an issue", changesData: true },
  ],
  ...over,
});
const setList = (...connectors: unknown[]) => {
  mocks.list = parseConnectorsResponse({ ok: true, connectors });
};

beforeEach(() => {
  mocks.status = "ready";
  setList(tracker());
});
afterEach(cleanup);

const openPicker = () => fireEvent.click(screen.getByRole("button", { name: "Add tools" }));

describe("connectors in the agent's tools group", () => {
  it("there is no separate connectors group: an added connector is a row among the tools and counts as one", () => {
    mount([connectorRow(ID1, "")]);
    expect(screen.queryByText("Connectors")).toBeNull();
    expect(screen.queryByRole("switch")).toBeNull();
    expect(screen.getByText("tracker")).toBeTruthy();
    expect(screen.getByText("Issues of the support team")).toBeTruthy();
    expect(screen.getByText("2 reviewed tools. Each person signs in with their own account.")).toBeTruthy();
    expect(screen.getByText(/^1 tool\(s\), 0 skill\(s\)/)).toBeTruthy();
    expect(screen.queryByText(/no longer exists/)).toBeNull();
  });

  it("a row that names some of the connector's tools counts only those", () => {
    mount([connectorRow(ID1, "list_issues, gone_tool")]);
    expect(screen.getByText("1 reviewed tool. Each person signs in with their own account.")).toBeTruthy();
  });

  it("the picker offers a connector whose tools were reviewed, and adding it stores a connector row", () => {
    mount([bash]);
    openPicker();
    const option = screen.getByRole("option", { name: /tracker/ });
    expect(option.textContent).toContain("Connector");
    expect(option.textContent).toContain("2 reviewed tools");
    fireEvent.click(screen.getByRole("checkbox", { name: "tracker" }));
    fireEvent.click(screen.getByRole("button", { name: /^Add/ }));
    expect(saved).toEqual([bash, { id: ID1, type: "connector", name: "tracker", config: [] }]);
  });

  // Reported from a live instance with dozens of tools: the connector sat at the very end of the picker and was not found.
  it("the picker lists connectors before the tools", () => {
    const many = Array.from({ length: 40 }, (_, i) => ({ id: `t${i}`, name: `tool ${i}`, description: "d", category: "default", type: "function", config: [] }));
    render(
      <NextIntlClientProvider locale="en" messages={en}>
        <ToolsSection agent={{} as any} refs={{ ...refs, tools: many } as any} editor={{ tools: [], skills: [], setTools: vi.fn(), setSkills: vi.fn() } as any} />
      </NextIntlClientProvider>,
    );
    openPicker();
    const options = screen.getAllByRole("option");
    expect(options).toHaveLength(41);
    expect(options[0].textContent).toContain("tracker");
  });

  it("the picker leaves out a connector that is not ready or has no reviewed tool", () => {
    setList(tracker({ ready: false }), tracker({ id: ID2, name: "wiki", tools: [] }));
    mount([bash]);
    openPicker();
    expect(screen.queryByRole("checkbox", { name: "tracker" })).toBeNull();
    expect(screen.queryByRole("checkbox", { name: "wiki" })).toBeNull();
  });

  it("a connector the agent already has is shown as added in the picker", () => {
    mount([connectorRow(ID1, "")]);
    openPicker();
    expect((screen.getByRole("checkbox", { name: "tracker" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("remove takes only that row away and leaves the others exactly as they were", () => {
    const keep = connectorRow(ID2, "a,b");
    mount([bash, connectorRow(ID1), keep]);
    fireEvent.click(screen.getByRole("button", { name: "Remove tracker" }));
    expect(saved).toEqual([bash, keep]);
  });

  it("a connector that cannot be found keeps a row that can be removed, also while the list loads", () => {
    mocks.list = [];
    mocks.status = "loading";
    const row = connectorRow(ID2);
    mount([row]);
    expect(screen.getByText("Connector 9f8e7d6c")).toBeTruthy();
    expect(screen.getByText("This connector cannot be found any more. You can remove it.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Remove Connector 9f8e7d6c" }));
    expect(saved).toEqual([]);
  });

  it("the row's icon is hidden from screen readers", () => {
    mount([connectorRow(ID1)]);
    const row = screen.getByText("tracker").closest("div.rounded-lg")!;
    const icons = row.querySelectorAll("svg");
    expect(icons.length).toBeGreaterThan(0);
    for (const svg of icons) expect(svg.getAttribute("aria-hidden")).toBe("true");
  });

  it("is German and formal", () => {
    mount([connectorRow(ID1, "")], "de");
    expect(screen.getByText("Konnektor")).toBeTruthy();
    expect(screen.getByText("2 geprüfte Tools. Jede Person meldet sich mit ihrem eigenen Konto an.")).toBeTruthy();
  });
});
