// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { DynamicToolUIPart } from "ai";
import { NextIntlClientProvider } from "next-intl";
import * as React from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/",
}));

import de from "@/messages/de.json";
import en from "@/messages/en.json";

// The review card loads its tool list from the server; here the list is whatever the test stored.
const loadReviewList = vi.fn<(connector: string) => Promise<unknown>>();
vi.mock("@/lib/connectors", async (original) => ({
  ...(await original<typeof import("@/lib/connectors")>()),
  loadConnectorReviewList: (connector: string) => loadReviewList(connector),
}));

import { ConnectorCard } from "./connector-approval";
import { parseReviewList } from "./connector-card-data";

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

/** What GET /connectors/review-list answers for these tools. */
const stored = (tools: unknown[], extra: Record<string, unknown> = {}) => ({
  ok: true,
  connector: { id: "c1", name: "crm" },
  storedAt: "2026-12-18T10:00:00.000Z",
  own: true,
  tools,
  ...extra,
});

function Tree({ children, locale = "en" }: { children: React.ReactNode; locale?: "en" | "de" }) {
  return (
    <NextIntlClientProvider locale={locale} messages={locale === "en" ? en : de}>
      {children}
    </NextIntlClientProvider>
  );
}

const part = (type: string, input: Record<string, unknown>, extra: Record<string, unknown> = {}) =>
  ({ type: `tool-${type}`, toolCallId: "c1", state: "approval-requested", input, approval: { id: "ap-1" }, ...extra }) as unknown as DynamicToolUIPart;

const show = (p: DynamicToolUIPart, respond = vi.fn(), locale: "en" | "de" = "en") => {
  render(
    <Tree locale={locale}>
      <ConnectorCard part={p} addToolApprovalResponse={respond} />
    </Tree>,
  );
  return respond;
};

/** Shows the review card for a stored list and waits until the list is on screen. */
const showReview = async (list: unknown, respond = vi.fn(), locale: "en" | "de" = "en") => {
  loadReviewList.mockResolvedValue(list);
  show(part("sidekick_connector_review", { connector: "crm" }), respond, locale);
  await waitFor(() => expect(screen.queryByRole("status")).toBeNull());
  return respond;
};

beforeEach(() => {
  loadReviewList.mockReset();
  loadReviewList.mockResolvedValue(stored([]));
});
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
    show(part("sidekick_connector_propose", input), vi.fn(), "de");
    expect(screen.getByText("Die Plattform kontaktiert")).toBeTruthy();
    expect(screen.getByText("Eine Verbindung zu einem anderen System erlauben?")).toBeTruthy();
    expect(screen.getByText("Adresse")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Erlauben" })).toBeTruthy();
  });
});

describe("the review card", async () => {
  const list = stored([
    tool("read_deal", { readOnlyHint: true, description: "Reads a deal" }),
    tool("update_deal", { readOnlyHint: false, state: "changed", description: "Updates a deal" }),
    tool("old_tool", { state: "reviewed", description: "No hint at all" }),
  ]);

  test("one row per tool; pre-selection comes from the server's hint; new and changed are labelled", async () => {
    await showReview(list);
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

  test("Save sends exactly the chosen value per tool with the fingerprint that was shown", async () => {
    const respond = await showReview(list);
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

  test("without a stored list Save is off, the card says what to do, and Deny still works", async () => {
    const respond = await showReview(stored([], { storedAt: null, own: false }));
    expect(screen.getByRole("alert").textContent).toBe("No tools are stored for this connector yet. Ask the Sidekick to list them first.");
    expect(screen.queryByText(/stored by another person/)).toBeNull();
    expect((screen.getByRole("button", { name: "Save review" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Deny" }));
    expect(respond).toHaveBeenCalledWith({ id: "ap-1", approved: false });
  });

  test("a long description is collapsed with a control, and the list scrolls inside the card", async () => {
    const long = "A very long description. ".repeat(30);
    await showReview(stored([tool("big", { description: long })]));
    const text = screen.getByText(long.trim());
    expect(text.className).toContain("line-clamp-2");
    const more = screen.getByRole("button", { name: "Show more: big" });
    expect(more.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(more);
    expect(text.className).not.toContain("line-clamp-2");
    expect(screen.getByRole("button", { name: "Show less: big" }).getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByRole("region", { name: "Tools of crm" }).className).toContain("overflow-y-auto");
  });

  test("a saved setting is the pre-selection; without one the hint decides", async () => {
    await showReview(
      stored([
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

  test("a shortened description says so, collapsed and expanded", async () => {
    const long = "Long text. ".repeat(30);
    await showReview(
      stored([tool("big", { description: long, descriptionTruncated: true })]),
    );
    expect(screen.getByText("This description is longer than shown.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Show more.*big/ }));
    expect(screen.getByText("This description is longer than shown.")).toBeTruthy();
  });

  test("hidden characters in the provider's text are made visible: tool name, description, input names and descriptions", async () => {
    await showReview(
      stored([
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

  test("the expanded row lists the inputs: name, type, required, description; and says when there are more", async () => {
    await showReview(
      stored([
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

  test("a tool named like an object property is decided and sent like any other", async () => {
    const respond = await showReview(
      stored([tool("constructor", { readOnlyHint: true }), tool("toString")]),
    );
    fireEvent.click(within(screen.getByRole("radiogroup", { name: /toString/ })).getByRole("radio", { name: "Off" }));
    fireEvent.click(screen.getByRole("button", { name: "Save review" }));
    const reason = JSON.parse((respond.mock.calls[0][0] as { reason: string }).reason);
    expect(reason.tools).toEqual({
      constructor: { choice: "reads", fingerprint: "fp-constructor" },
      toString: { choice: "off", fingerprint: "fp-toString" },
    });
  });

  test("a tool the provider changed is pre-selected by the hint, not by its old setting", async () => {
    await showReview(
      stored([
        tool("a", { state: "changed", readOnlyHint: true, setting: "off" }),
        tool("b", { state: "changed", readOnlyHint: false, setting: "reads" }),
      ]),
    );
    const checked = (n: RegExp) => within(screen.getByRole("radiogroup", { name: n })).getByRole("radio", { checked: true }).getAttribute("value");
    expect(checked(/What a may do/)).toBe("reads");
    expect(checked(/What b may do/)).toBe("changes");
  });

  test("expand buttons name their tool and point at the description", async () => {
    const long = "Long text. ".repeat(30);
    await showReview(
      stored([tool("one", { description: long }), tool("two", { description: long })]),
    );
    const b1 = screen.getByRole("button", { name: "Show more: one" });
    const b2 = screen.getByRole("button", { name: "Show more: two" });
    expect(b1.getAttribute("aria-controls")).toBeTruthy();
    expect(document.getElementById(b1.getAttribute("aria-controls")!)?.textContent).toContain("Long text.");
    expect(b1.getAttribute("aria-controls")).not.toBe(b2.getAttribute("aria-controls"));
  });

  test("a stored list says who-less: stored by another person, on a date, maybe out of date", async () => {
    await showReview(
      stored([tool("a")], { own: false, storedAt: "2026-12-10T09:00:00.000Z" }),
    );
    const line = screen.getByText(/stored by another person/);
    expect(line.textContent).toContain("Dec 10, 2026");
    expect(line.textContent).toContain("out of date");
    expect(line.textContent).not.toContain("42");
  });

  test("a live list has no stored line", async () => {
    await showReview(stored([tool("a")], { own: true }));
    expect(screen.queryByText(/stored by another person/)).toBeNull();
  });

  test("a short description has no expand control", async () => {
    await showReview(stored([tool("a")]));
    expect(screen.queryByRole("button", { name: "Show more" })).toBeNull();
  });

  test("the call names the connector only, and the card asks the server for that connector's list", async () => {
    await showReview(list);
    expect(loadReviewList).toHaveBeenCalledTimes(1);
    expect(loadReviewList).toHaveBeenCalledWith("crm");
    expect(screen.getByText("(3 tools)")).toBeTruthy();
  });

  // Found on a real server with dozens of tools: the list has to be complete and scroll inside the card.
  test("a large server: every tool gets a row and all of them are sent", async () => {
    const many = Array.from({ length: 60 }, (_, i) => tool(`tool_${i}`, { readOnlyHint: i % 2 === 0 }));
    const respond = await showReview(stored(many));
    expect(screen.getAllByRole("radiogroup")).toHaveLength(60);
    fireEvent.click(screen.getByRole("button", { name: "Save review" }));
    const reason = JSON.parse((respond.mock.calls[0][0] as { reason: string }).reason);
    expect(Object.keys(reason.tools)).toHaveLength(60);
    expect(reason.tools.tool_0).toEqual({ choice: "reads", fingerprint: "fp-tool_0" });
    expect(reason.tools.tool_1).toEqual({ choice: "changes", fingerprint: "fp-tool_1" });
  });

  test("while the list loads Save is off and Deny works", async () => {
    loadReviewList.mockReturnValue(new Promise(() => {}));
    const respond = show(part("sidekick_connector_review", { connector: "crm" }));
    expect(screen.getByRole("status").textContent).toBe("Loading the tools…");
    expect((screen.getByRole("button", { name: "Save review" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Deny" }));
    expect(respond).toHaveBeenCalledWith({ id: "ap-1", approved: false });
  });

  test.each([
    ["the request fails", () => Promise.reject(new Error("offline"))],
    ["the answer is not a list", () => Promise.resolve({ ok: false, error: "only a super admin can review a connector's tools" })],
  ])("when %s the card says so, keeps Save off, and Try again loads the list", async (_name, answer) => {
    loadReviewList.mockImplementationOnce(answer);
    show(part("sidekick_connector_review", { connector: "crm" }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("The tools could not be loaded.");
    expect(document.body.textContent).not.toContain("super admin can review");
    expect((screen.getByRole("button", { name: "Save review" }) as HTMLButtonElement).disabled).toBe(true);
    loadReviewList.mockResolvedValue(list);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("radiogroup", { name: /read_deal/ })).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
    expect((screen.getByRole("button", { name: "Save review" }) as HTMLButtonElement).disabled).toBe(false);
  });

  test("the German card loads and labels the same way", async () => {
    await showReview(list, vi.fn(), "de");
    expect(screen.getByRole("button", { name: "Prüfung speichern" })).toBeTruthy();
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
    // The tool's own sentence is written for the model, in English: the card shows its own text instead.
    expect(screen.queryByText("\"crm\" was saved. Nothing was contacted.")).toBeNull();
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
    expect(screen.queryByText("Set up. People sign in on the page at login.example.org.")).toBeNull();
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

describe("reading the server's list", () => {
  test("keeps the order, the first of two tools with one name, and a tool named like an object property", () => {
    const list = parseReviewList(stored([tool("b"), tool("__proto__"), tool("b", { description: "second" }), tool("a")]))!;
    expect(list.tools.map((t) => t.name)).toEqual(["b", "__proto__", "a"]);
    expect(list.tools[0].description).toBe("Does b");
  });

  test("leaves out entries without a name or a fingerprint, and unknown states and settings fall back", () => {
    const list = parseReviewList(
      stored([{ description: "nameless", fingerprint: "f" }, { name: "nofp" }, tool("ok", { state: "weird", setting: "everything", inputs: "none" })]),
    )!;
    expect(list.tools).toEqual([{ name: "ok", description: "Does ok", state: "new", fingerprint: "fp-ok", setting: null, inputs: [] }]);
  });

  test("an answer that is not a list is nothing", () => {
    for (const bad of [null, "text", [], { ok: false, tools: [] }, { ok: true }, { ok: true, tools: "x" }]) expect(parseReviewList(bad)).toBeNull();
  });

  test("says whose list it is only as own or not, and when it was stored", () => {
    expect(parseReviewList(stored([], { own: false, storedAt: "2026-12-10T09:00:00.000Z" }))).toMatchObject({ own: false, storedAt: "2026-12-10T09:00:00.000Z" });
    expect(parseReviewList(stored([], { own: "yes", storedAt: 5 }))).toMatchObject({ own: false, storedAt: null });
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
