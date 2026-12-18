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
  config: [{ name: "tools", type: "string", value: tools }],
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

beforeEach(() => {
  mocks.status = "ready";
  mocks.list = parseConnectorsResponse({
    ok: true,
    connectors: [{ id: ID1, name: "tracker", description: "", ready: true, connected: true, tools: [] }],
  });
});
afterEach(cleanup);

describe("Connectors group in the agent's tools section", () => {
  it("is not rendered when the agent has no connector rows", () => {
    mount([bash]);
    expect(screen.queryByText("Connectors")).toBeNull();
    expect(screen.queryByText(/Adding a connector stays with the Sidekick/)).toBeNull();
  });

  it("lists the connectors switched on, by name, with the help line", () => {
    mount([connectorRow(ID1), connectorRow(ID2)]);
    expect(screen.getByText("Connectors")).toBeTruthy();
    expect(screen.getByText("tracker")).toBeTruthy();
    expect(screen.getByText("Connector 9f8e7d6c")).toBeTruthy();
    expect(screen.getByText("Adding a connector stays with the Sidekick in this version.")).toBeTruthy();
  });

  it("falls back to the generic name while the list is missing", () => {
    mocks.list = [];
    mocks.status = "loading";
    mount([connectorRow(ID1)]);
    expect(screen.getByText("Connector 11111111")).toBeTruthy();
  });

  it("does not show a connector row among the tools nor count it as one", () => {
    mount([connectorRow(ID1)]);
    expect(screen.queryByText(/no longer exists/)).toBeNull();
    expect(screen.getByText(/^0 tool\(s\), 0 skill\(s\)/)).toBeTruthy();
  });

  it("the off switch removes only that row and leaves the others exactly as they were", () => {
    const keep = connectorRow(ID2, "a,b");
    mount([bash, connectorRow(ID1), keep]);
    fireEvent.click(screen.getByRole("switch", { name: "Use connector tracker" }));
    expect(saved).toEqual([bash, keep]);
  });

  it("switching one off and on again puts the row back at its place, so nothing is unsaved", () => {
    const first = connectorRow(ID1, "x");
    const second = connectorRow(ID2, "y");
    mount([first, bash, second]);
    fireEvent.click(screen.getByRole("switch", { name: "Use connector tracker" }));
    fireEvent.click(screen.getByRole("switch", { name: "Use connector tracker" }));
    expect(saved).toEqual([first, bash, second]);
  });

  it("the group icons are hidden from screen readers", () => {
    mount([connectorRow(ID1)]);
    const group = screen.getByText("Connectors").closest("div.space-y-3")!;
    const icons = group.querySelectorAll("svg");
    expect(icons.length).toBeGreaterThan(0);
    for (const svg of icons) expect(svg.getAttribute("aria-hidden")).toBe("true");
  });

  it("can be switched back on before saving", () => {
    const row = connectorRow(ID1, "x");
    mount([row]);
    const sw = screen.getByRole("switch", { name: "Use connector tracker" });
    fireEvent.click(sw);
    expect(saved).toEqual([]);
    fireEvent.click(screen.getByRole("switch", { name: "Use connector tracker" }));
    expect(saved).toEqual([row]);
  });

  it("is German and formal", () => {
    mount([connectorRow(ID1)], "de");
    expect(screen.getByText("Konnektoren")).toBeTruthy();
    expect(screen.getByRole("switch", { name: "Konnektor tracker verwenden" })).toBeTruthy();
  });
});
