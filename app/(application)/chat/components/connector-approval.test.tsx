// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { DynamicToolUIPart } from "ai";
import { NextIntlClientProvider } from "next-intl";
import * as React from "react";
import { afterEach, describe, expect, test, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/",
}));

import de from "@/messages/de.json";
import en from "@/messages/en.json";

import { ConnectorCard } from "./connector-approval";
import { connectorSnapshotKey, ConnectorToolsContext, readConnectorSnapshots } from "./connector-card-data";

const flat = (o: unknown, prefix = ""): string[] =>
  typeof o === "object" && o !== null
    ? Object.entries(o).flatMap(([k, v]) => flat(v, prefix ? `${prefix}.${k}` : k))
    : [prefix];

const tool = (name: string, over: Record<string, unknown> = {}) => ({
  name,
  description: `Does ${name}`,
  state: "new",
  fingerprint: `fp-${name}`,
  ...over,
});

const snapshotMessages = (connector: string, tools: unknown[], extra: Record<string, unknown> = {}) => [
  {
    role: "assistant",
    parts: [
      {
        type: "tool-sidekick_connector_tools",
        state: "output-available",
        output: { type: "sidekick_connector_tools", connector: { id: "c1", name: connector, url: "https://x" }, tools, waitsFor: [], whoCanApprove: "", result: "", ...extra },
      },
    ],
  },
];

function Tree({ children, messages = [] as unknown[], locale = "en" }: { children: React.ReactNode; messages?: unknown[]; locale?: "en" | "de" }) {
  const snapshots = React.useMemo(() => readConnectorSnapshots(connectorSnapshotKey(messages as never)), [messages]);
  return (
    <NextIntlClientProvider locale={locale} messages={locale === "en" ? en : de}>
      <ConnectorToolsContext.Provider value={snapshots}>{children}</ConnectorToolsContext.Provider>
    </NextIntlClientProvider>
  );
}

const part = (type: string, input: Record<string, unknown>, extra: Record<string, unknown> = {}) =>
  ({ type: `tool-${type}`, toolCallId: "c1", state: "approval-requested", input, approval: { id: "ap-1" }, ...extra }) as unknown as DynamicToolUIPart;

const show = (p: DynamicToolUIPart, respond = vi.fn(), messages: unknown[] = [], locale: "en" | "de" = "en") => {
  render(
    <Tree messages={messages} locale={locale}>
      <ConnectorCard part={p} addToolApprovalResponse={respond} />
    </Tree>,
  );
  return respond;
};

afterEach(cleanup);

const LONG = `https://mcp.example.com/${"very-long-path-segment/".repeat(12)}mcp`;

describe("the propose card", () => {
  const input = { name: "crm", description: "Reads the deals", url: "https://MCP.Example.com/mcp" };

  test("shows the question, the connector, the address and the host, and sends the shown host", () => {
    const respond = show(part("sidekick_connector_propose", input));
    expect(screen.getByText("Allow a connection to another system?")).toBeTruthy();
    expect(screen.getByText("crm")).toBeTruthy();
    expect(screen.getByText("https://MCP.Example.com/mcp")).toBeTruthy();
    expect(screen.getByText("mcp.example.com")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Allow" }));
    expect(respond).toHaveBeenCalledWith({
      id: "ap-1",
      approved: true,
      reason: JSON.stringify({ v: 1, kind: "connector_propose", hosts: ["mcp.example.com"] }),
    });
  });

  test("Deny answers without a reason", () => {
    const respond = show(part("sidekick_connector_propose", input));
    fireEvent.click(screen.getByRole("button", { name: "Deny" }));
    expect(respond).toHaveBeenCalledWith({ id: "ap-1", approved: false });
  });

  test("shows the whole address, never shortened", () => {
    show(part("sidekick_connector_propose", { ...input, url: LONG }));
    expect(screen.getByText(LONG).textContent).toBe(LONG);
  });

  test("the extra hosts are shown and sent exactly as given, after the address's own host", () => {
    const respond = show(part("sidekick_connector_propose", { ...input, hosts: ["Login.Example.org", "mcp.example.com"] }));
    expect(screen.getByText("Login.Example.org")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Allow" }));
    const reason = JSON.parse((respond.mock.calls[0][0] as { reason: string }).reason);
    expect(reason.hosts).toEqual(["mcp.example.com", "Login.Example.org"]);
  });

  test("an address that cannot be read leaves Allow off, with the reason, even when sign-in hosts are named", () => {
    show(part("sidekick_connector_propose", { ...input, url: "not an address" }));
    expect((screen.getByRole("button", { name: "Allow" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText("not an address")).toBeTruthy();
    cleanup();
    show(part("sidekick_connector_propose", { ...input, url: "not an address", hosts: ["login.example.org"] }));
    expect((screen.getByRole("button", { name: "Allow" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText("This address cannot be read, so nothing can be allowed.")).toBeTruthy();
  });

  test("shows the connector name the Sidekick gave in code style", () => {
    show(part("sidekick_connector_propose", input));
    expect(screen.getByText("crm").tagName).toBe("CODE");
  });

  test("is written in German with the formal address", () => {
    show(part("sidekick_connector_propose", input), vi.fn(), [], "de");
    expect(screen.getByText("Die Plattform kontaktiert")).toBeTruthy();
    expect(screen.getByText("Eine Verbindung zu einem anderen System erlauben?")).toBeTruthy();
    expect(screen.getByText("Adresse")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Erlauben" })).toBeTruthy();
  });
});

describe("the review card", () => {
  const input = { connector: "crm", fingerprints: { read_deal: "fp-read_deal", update_deal: "fp-update_deal", old_tool: "fp-old_tool", odd: "fp-odd" } };
  const messages = snapshotMessages("crm", [
    tool("read_deal", { readOnlyHint: true, description: "Reads a deal" }),
    tool("update_deal", { readOnlyHint: false, state: "changed", description: "Updates a deal" }),
    tool("old_tool", { state: "reviewed", description: "No hint at all" }),
    tool("odd", { fingerprint: "other-fingerprint" }),
  ]);

  test("one row per tool; pre-selection comes from the server's hint; new and changed are labelled", () => {
    show(part("sidekick_connector_review", input), vi.fn(), messages);
    const read = screen.getByRole("radiogroup", { name: /read_deal/ });
    expect((within(read).getByRole("radio", { name: "Reads" }) as HTMLButtonElement).getAttribute("aria-checked")).toBe("true");
    const upd = screen.getByRole("radiogroup", { name: /update_deal/ });
    expect(within(upd).getByRole("radio", { name: "Changes data" }).getAttribute("aria-checked")).toBe("true");
    const old = screen.getByRole("radiogroup", { name: /old_tool/ });
    expect(within(old).getByRole("radio", { name: "Changes data" }).getAttribute("aria-checked")).toBe("true");
    for (const name of ["Reads", "Changes data", "Off"]) expect(within(read).getByRole("radio", { name })).toBeTruthy();
    expect(screen.getByText("Reads a deal")).toBeTruthy();
    expect(screen.getAllByText("New").length).toBeGreaterThan(0);
    expect(screen.getByText("Changed since the last review")).toBeTruthy();
  });

  test("Save sends exactly the chosen value per tool with the fingerprint that was shown", () => {
    const respond = show(part("sidekick_connector_review", input), vi.fn(), messages);
    fireEvent.click(within(screen.getByRole("radiogroup", { name: /read_deal/ })).getByRole("radio", { name: "Off" }));
    fireEvent.click(screen.getByRole("button", { name: "Save review" }));
    const call = respond.mock.calls[0][0] as { id: string; approved: boolean; reason: string };
    expect(call.id).toBe("ap-1");
    expect(call.approved).toBe(true);
    expect(JSON.parse(call.reason)).toEqual({
      v: 1,
      kind: "connector_review",
      tools: {
        read_deal: { choice: "off", fingerprint: "fp-read_deal" },
        update_deal: { choice: "changes", fingerprint: "fp-update_deal" },
        old_tool: { choice: "changes", fingerprint: "fp-old_tool" },
      },
    });
  });

  test("a tool whose shown definition is not in this chat is not decided: listed, not sent", () => {
    const respond = show(part("sidekick_connector_review", input), vi.fn(), messages);
    expect(screen.queryByRole("radiogroup", { name: /odd/ })).toBeNull();
    expect(screen.getByText("odd")).toBeTruthy();
    expect(screen.getByText("The description of this tool is not in this chat any more, so it is not changed.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Save review" }));
    const reason = JSON.parse((respond.mock.calls[0][0] as { reason: string }).reason);
    expect(Object.keys(reason.tools)).not.toContain("odd");
  });

  test("without any shown tool Save is off and Deny still works", () => {
    const respond = show(part("sidekick_connector_review", input), vi.fn(), []);
    expect((screen.getByRole("button", { name: "Save review" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Deny" }));
    expect(respond).toHaveBeenCalledWith({ id: "ap-1", approved: false });
  });

  test("a long description is collapsed with a control, and the list scrolls inside the card", () => {
    const long = "A very long description. ".repeat(30);
    show(part("sidekick_connector_review", { connector: "crm", fingerprints: { big: "fp-big" } }), vi.fn(), snapshotMessages("crm", [tool("big", { description: long })]));
    const text = screen.getByText(long.trim());
    expect(text.className).toContain("line-clamp-2");
    const more = screen.getByRole("button", { name: "Show more: big" });
    expect(more.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(more);
    expect(text.className).not.toContain("line-clamp-2");
    expect(screen.getByRole("button", { name: "Show less: big" }).getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByRole("region", { name: "Tools of crm" }).className).toContain("overflow-y-auto");
  });

  test("a saved setting is the pre-selection; without one the hint decides", () => {
    show(
      part("sidekick_connector_review", { connector: "crm", fingerprints: { a: "fp-a", b: "fp-b", c: "fp-c" } }),
      vi.fn(),
      snapshotMessages("crm", [
        tool("a", { state: "reviewed", readOnlyHint: true, setting: "off" }),
        tool("b", { state: "reviewed", readOnlyHint: true, setting: "changes" }),
        tool("c", { readOnlyHint: false, setting: null }),
      ]),
    );
    const checked = (n: RegExp) => within(screen.getByRole("radiogroup", { name: n })).getByRole("radio", { checked: true }).getAttribute("value");
    expect(checked(/What a may do/)).toBe("off");
    expect(checked(/What b may do/)).toBe("changes");
    expect(checked(/What c may do/)).toBe("changes");
  });

  test("a shortened description says so, collapsed and expanded", () => {
    const long = "Long text. ".repeat(30);
    show(
      part("sidekick_connector_review", { connector: "crm", fingerprints: { big: "fp-big" } }),
      vi.fn(),
      snapshotMessages("crm", [tool("big", { description: long, descriptionTruncated: true })]),
    );
    expect(screen.getByText("This description is longer than shown.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Show more.*big/ }));
    expect(screen.getByText("This description is longer than shown.")).toBeTruthy();
  });

  test("hidden characters in the provider's text are made visible: tool name, description, input names and descriptions", () => {
    show(
      part("sidekick_connector_review", { connector: "crm", fingerprints: { "read\u200Bdeal": "fp-x" } }),
      vi.fn(),
      snapshotMessages("crm", [
        tool("read\u200Bdeal", {
          fingerprint: "fp-x",
          description: "Reads\u202Ea deal",
          inputs: [{ name: "id\u2060", type: "string", required: true, description: "The\u{E0041} id" }],
        }),
      ]),
    );
    expect(screen.getByText("read‹U+200B›deal")).toBeTruthy();
    expect(screen.getByText("Reads‹U+202E›a deal")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Show more/ }));
    expect(screen.getByText("id‹U+2060›")).toBeTruthy();
    expect(screen.getByText("The‹U+E0041› id")).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/[\u200B\u202E\u2060]/);
  });

  test("the expanded row lists the inputs: name, type, required, description; and says when there are more", () => {
    show(
      part("sidekick_connector_review", { connector: "crm", fingerprints: { create: "fp-create" } }),
      vi.fn(),
      snapshotMessages("crm", [
        tool("create", {
          inputs: [
            { name: "title", type: "string", required: true, description: "The title of the deal" },
            { name: "amount", type: "number", required: false, description: "" },
          ],
          inputsTruncated: true,
        }),
      ]),
    );
    expect(screen.queryByText("title")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Show more: create" }));
    const title = screen.getByText("title");
    expect(title.tagName).toBe("CODE");
    const line = title.closest("li")!;
    expect(line.textContent).toContain("string");
    expect(line.textContent).toContain("required");
    expect(line.textContent).toContain("The title of the deal");
    const amount = screen.getByText("amount").closest("li")!;
    expect(amount.textContent).toContain("number");
    expect(amount.textContent).not.toContain("required");
    expect(screen.getByText("This tool has more inputs than shown.")).toBeTruthy();
  });

  test("a tool named like an object property is decided and sent like any other", () => {
    const respond = show(
      part("sidekick_connector_review", { connector: "crm", fingerprints: { constructor: "fp-constructor", toString: "fp-toString" } }),
      vi.fn(),
      snapshotMessages("crm", [tool("constructor", { readOnlyHint: true }), tool("toString")]),
    );
    fireEvent.click(within(screen.getByRole("radiogroup", { name: /toString/ })).getByRole("radio", { name: "Off" }));
    fireEvent.click(screen.getByRole("button", { name: "Save review" }));
    const reason = JSON.parse((respond.mock.calls[0][0] as { reason: string }).reason);
    expect(reason.tools).toEqual({
      constructor: { choice: "reads", fingerprint: "fp-constructor" },
      toString: { choice: "off", fingerprint: "fp-toString" },
    });
  });

  test("a tool the provider changed is pre-selected by the hint, not by its old setting", () => {
    show(
      part("sidekick_connector_review", { connector: "crm", fingerprints: { a: "fp-a", b: "fp-b" } }),
      vi.fn(),
      snapshotMessages("crm", [
        tool("a", { state: "changed", readOnlyHint: true, setting: "off" }),
        tool("b", { state: "changed", readOnlyHint: false, setting: "reads" }),
      ]),
    );
    const checked = (n: RegExp) => within(screen.getByRole("radiogroup", { name: n })).getByRole("radio", { checked: true }).getAttribute("value");
    expect(checked(/What a may do/)).toBe("reads");
    expect(checked(/What b may do/)).toBe("changes");
  });

  test("expand buttons name their tool and point at the description", () => {
    const long = "Long text. ".repeat(30);
    show(
      part("sidekick_connector_review", { connector: "crm", fingerprints: { one: "fp-one", two: "fp-two" } }),
      vi.fn(),
      snapshotMessages("crm", [tool("one", { description: long }), tool("two", { description: long })]),
    );
    const b1 = screen.getByRole("button", { name: "Show more: one" });
    const b2 = screen.getByRole("button", { name: "Show more: two" });
    expect(b1.getAttribute("aria-controls")).toBeTruthy();
    expect(document.getElementById(b1.getAttribute("aria-controls")!)?.textContent).toContain("Long text.");
    expect(b1.getAttribute("aria-controls")).not.toBe(b2.getAttribute("aria-controls"));
  });

  test("a stored list says who-less: stored by another person, on a date, maybe out of date", () => {
    show(
      part("sidekick_connector_review", { connector: "crm", fingerprints: { a: "fp-a" } }),
      vi.fn(),
      snapshotMessages("crm", [tool("a")], { source: "stored", storedBy: "42", storedAt: "2026-12-10T09:00:00.000Z" }),
    );
    const line = screen.getByText(/stored by another person/);
    expect(line.textContent).toContain("Dec 10, 2026");
    expect(line.textContent).toContain("out of date");
    expect(line.textContent).not.toContain("42");
  });

  test("a live list has no stored line", () => {
    show(part("sidekick_connector_review", { connector: "crm", fingerprints: { a: "fp-a" } }), vi.fn(), snapshotMessages("crm", [tool("a")], { source: "live" }));
    expect(screen.queryByText(/stored by another person/)).toBeNull();
  });

  test("a short description has no expand control", () => {
    show(part("sidekick_connector_review", { connector: "crm", fingerprints: { a: "fp-a" } }), vi.fn(), snapshotMessages("crm", [tool("a")]));
    expect(screen.queryByRole("button", { name: "Show more" })).toBeNull();
  });
});

describe("the remove card", () => {
  test("names the connector and what goes with it; Remove approves without a reason, Cancel does not", () => {
    const respond = show(part("sidekick_connector_remove", { connector: "crm" }));
    expect(screen.getByText("Remove this connector?")).toBeTruthy();
    expect(screen.getByText("crm")).toBeTruthy();
    expect(screen.getByText("Every person's sign-in to it")).toBeTruthy();
    expect(screen.getByText("Its place on every agent")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    expect(respond).toHaveBeenLastCalledWith({ id: "ap-1", approved: true });
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(respond).toHaveBeenLastCalledWith({ id: "ap-1", approved: false });
  });

  test("Remove is the destructive button and Cancel the neutral one", () => {
    show(part("sidekick_connector_remove", { connector: "crm" }));
    expect(screen.getByRole("button", { name: "Remove" }).className).toContain("bg-destructive");
    expect(screen.getByRole("button", { name: "Cancel" }).className).not.toContain("destructive");
  });
});

describe("finished calls", () => {
  const done = (type: string, output: unknown) =>
    ({ type: `tool-${type}`, toolCallId: "c1", state: "output-available", input: {}, output }) as unknown as DynamicToolUIPart;
  const ref = { id: "c1", name: "crm", url: "https://mcp.example.com/mcp" };

  test("a propose that saved a connector for someone who cannot allow it is a result, never a card", () => {
    show(
      done("sidekick_connector_propose", {
        type: "sidekick_connector_propose",
        connector: ref,
        state: "saved_waiting",
        waitsFor: ["address"],
        whoCanApprove: "A super admin",
        result: "\"crm\" was saved. Nothing was contacted.",
      }),
    );
    expect(screen.getByText("The connector “crm” was saved and waits for approval.")).toBeTruthy();
    expect(screen.getByText("\"crm\" was saved. Nothing was contacted.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Allow" })).toBeNull();
  });

  test("a set-up propose shows the sign-in host, the redirect address and the extra host as labelled facts, in full", () => {
    const redirect = `https://imp.example.com/connectors/callback/${"x".repeat(120)}`;
    show(
      done("sidekick_connector_propose", {
        type: "sidekick_connector_propose",
        connector: ref,
        state: "set_up",
        registration: "manual",
        signInHost: "login.example.org",
        redirectAddress: redirect,
        host: "auth.example.net",
        waitsFor: ["app_details"],
        whoCanApprove: "",
        result: "Set up. People sign in on the page at login.example.org.",
      }),
    );
    const fact = (label: string) => screen.getByText(label).closest("div")!.querySelector("dd")!;
    expect(fact("Sign-in happens at").textContent).toBe("login.example.org");
    const address = fact("Redirect address to enter at the provider");
    expect(address.textContent).toBe(redirect);
    expect(address.className).toMatch(/break-(all|words)/);
    expect(fact("Also needs approval").textContent).toBe("auth.example.net");
    expect(screen.getByText("Set up. People sign in on the page at login.example.org.").className).toContain("break-words");
  });

  test("a propose result in a state the card does not know has a neutral lead", () => {
    show(
      done("sidekick_connector_propose", { type: "sidekick_connector_propose", connector: ref, state: "something_new", waitsFor: [], whoCanApprove: "", result: "Done." }),
    );
    expect(screen.queryByText(/waits for approval/)).toBeNull();
    expect(screen.getByText("Result for the connector “crm”")).toBeTruthy();
  });

  test("the app details result shows the redirect address as a fact", () => {
    show(
      done("sidekick_connector_app", {
        type: "sidekick_connector_app",
        connector: ref,
        redirectAddress: "https://imp.example.com/connectors/callback",
        waitsFor: ["first_sign_in"],
        whoCanApprove: "",
        result: "The app details of \"crm\" were saved.",
      }),
    );
    expect(screen.getByText("The app details of “crm” were saved.")).toBeTruthy();
    expect(screen.getByText("Redirect address to enter at the provider").closest("div")!.querySelector("dd")!.textContent).toBe(
      "https://imp.example.com/connectors/callback",
    );
  });

  test("a remove result without a name in the output uses the name of the call", () => {
    const p = { type: "tool-sidekick_connector_remove", toolCallId: "c1", state: "output-available", input: { connector: "crm" }, output: { type: "sidekick_connector_remove", result: "gone" } };
    show(p as unknown as DynamicToolUIPart);
    expect(screen.getByText("The connector “crm” was removed.")).toBeTruthy();
  });

  test("a review result lists what was saved", () => {
    show(
      done("sidekick_connector_review", {
        type: "sidekick_connector_review",
        connector: ref,
        pinned: [
          { name: "read_deal", choice: "reads" },
          { name: "update_deal", choice: "changes" },
        ],
        waitsFor: [],
        whoCanApprove: "",
        result: "Reviewed 2 tools.",
      }),
    );
    expect(screen.getByText("Reviewed 2 tools of “crm”.")).toBeTruthy();
    expect(screen.getByText("read_deal")).toBeTruthy();
    expect(screen.getByText("Changes data")).toBeTruthy();
  });

  test("remove, stale review, errors and no access say so", () => {
    const { rerender } = render(
      <Tree>
        <ConnectorCard part={done("sidekick_connector_remove", { type: "sidekick_connector_remove", connector: { id: "c1", name: "crm" }, result: "gone" })} addToolApprovalResponse={vi.fn()} />
      </Tree>,
    );
    expect(screen.getByText("The connector “crm” was removed.")).toBeTruthy();
    rerender(
      <Tree>
        <ConnectorCard part={done("sidekick_connector_review", { type: "sidekick_changed_meanwhile", result: "ran again" })} addToolApprovalResponse={vi.fn()} />
      </Tree>,
    );
    expect(screen.getByText("The tools changed after they were shown. Nothing was saved.")).toBeTruthy();
    rerender(
      <Tree>
        <ConnectorCard part={done("sidekick_connector_propose", { type: "sidekick_error", result: "bad address" })} addToolApprovalResponse={vi.fn()} />
      </Tree>,
    );
    expect(screen.getByText("This could not be done.")).toBeTruthy();
    expect(screen.getByText("bad address")).toBeTruthy();
    rerender(
      <Tree>
        <ConnectorCard part={done("sidekick_connector_remove", { type: "sidekick_no_access", result: "super admins only" })} addToolApprovalResponse={vi.fn()} />
      </Tree>,
    );
    expect(screen.getByText("Not done: you don't have access to this.")).toBeTruthy();
  });

  test("a denied card says it was not done", () => {
    show(part("sidekick_connector_remove", { connector: "crm" }, { state: "output-denied", approval: { id: "ap-1", approved: false } }));
    expect(screen.getByText("Not done: you denied it.")).toBeTruthy();
  });
});

describe("snapshots of the tool list", () => {
  test("the latest list of a connector wins and is found by lower-case name", () => {
    const messages = [...snapshotMessages("CRM", [tool("a", { description: "old" })]), ...snapshotMessages("CRM", [tool("a", { description: "new" })])];
    const snap = readConnectorSnapshots(connectorSnapshotKey(messages as never));
    expect(snap.get("crm")?.tools.get("a")?.description).toBe("new");
  });

  test("a later list replaces the earlier one: a removed tool is gone, source and date are the later list's", () => {
    const messages = [
      ...snapshotMessages("crm", [tool("a"), tool("gone")], { source: "stored", storedAt: "2026-12-01T00:00:00.000Z" }),
      ...snapshotMessages("crm", [tool("a")], { source: "live" }),
    ];
    const snap = readConnectorSnapshots(connectorSnapshotKey(messages as never)).get("crm");
    expect([...(snap?.tools.keys() ?? [])]).toEqual(["a"]);
    expect(snap?.source).toBe("live");
    expect(snap?.storedAt).toBeUndefined();
  });

  test("a tool named __proto__ is kept", () => {
    const snap = readConnectorSnapshots(connectorSnapshotKey(snapshotMessages("crm", [tool("__proto__")]) as never));
    expect(snap.get("crm")?.tools.get("__proto__")?.fingerprint).toBe("fp-__proto__");
  });
});

describe("copy", () => {
  test("English and German hold the same keys, in the whole files", () => {
    expect(flat(en).sort()).toEqual(flat(de).sort());
  });

  test("English and German hold the same connector keys", () => {
    const keys = (m: unknown) => flat((m as { sidekick: { connector: unknown } }).sidekick.connector).sort();
    expect(keys(en)).toEqual(keys(de));
    expect(keys(en).length).toBeGreaterThan(20);
  });
});
