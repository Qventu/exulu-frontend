// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import deMessages from "@/messages/de.json";
import enMessages from "@/messages/en.json";
import { computeUntypedToolData } from "@/components/message-renderer-tool-data";

// Markdown rendering is not under test and drags in streamdown.
vi.mock("@/components/ai-elements/response", () => ({
  Response: ({ children }: { children: React.ReactNode }) => (
    <pre>{children}</pre>
  ),
}));

import { ToolCallResult } from "./tool-call-result";
import { ToolTrace } from "./tool-trace";

const call = (type: string, overrides: Record<string, unknown> = {}) =>
  ({
    type,
    toolCallId: `call-${Math.random().toString(36).slice(2, 8)}`,
    state: "output-available",
    input: { command: "ls" },
    output: { result: "ok" },
    ...overrides,
  }) as any;

const PARTS = [
  call("tool-bash"),
  call("tool-hubspot_list_tools"),
  call("tool-hubspot_read"),
  call("tool-hubspot_read"),
];

function renderTrace(parts = PARTS) {
  return render(
    <NextIntlClientProvider locale="en" messages={enMessages}>
      <ToolTrace parts={parts.map((p) => computeUntypedToolData(p).part)} />
    </NextIntlClientProvider>,
  );
}

describe("ToolTrace", () => {
  afterEach(cleanup);

  it("renders one card with the call count and the aggregate state", () => {
    renderTrace();
    expect(screen.getByText(enMessages.chat.toolTrace.title)).toBeDefined();
    expect(screen.getByText("4 calls")).toBeDefined();
    expect(screen.getByText("Completed")).toBeDefined();
  });

  it("shows the sequence with consecutive same-tool calls collapsed", () => {
    renderTrace();
    const sequence = screen.getByRole("list", {
      name: enMessages.chat.toolTrace.sequence,
    });
    const steps = within(sequence)
      .getAllByRole("listitem")
      .map((li) => li.textContent);
    expect(steps).toEqual(["Bash", "Hubspot list tools", "Hubspot read ×2"]);
  });

  it("opens to one row per call, named by its tool", () => {
    renderTrace();
    fireEvent.click(screen.getByText(enMessages.chat.toolTrace.title));
    const rows = screen.getAllByRole("button", { name: /Bash|Hubspot/ });
    // The header is named "Tool calls", so only the four rows match; each
    // row starts with its tool and input preview.
    const titles = [
      "Bash · ls",
      "Hubspot list tools · ls",
      "Hubspot read · ls",
      "Hubspot read · ls",
    ];
    expect(rows.length).toBe(titles.length);
    rows.forEach((row, index) => {
      expect(row.textContent?.startsWith(titles[index])).toBe(true);
    });
  });

  it("shows a finished parse_document row as the compact line, not the JSON dump", () => {
    const secret = "DOCUMENT-BODY-TEXT";
    renderTrace([
      call("tool-bash"),
      call("tool-parse_document", {
        input: { filename: "a.pdf" },
        output: { content: secret, totalPages: 12, fromStore: true },
      }),
    ]);
    fireEvent.click(screen.getByText(enMessages.chat.toolTrace.title));
    expect(screen.getByText("a.pdf · 12 pages")).toBeDefined();
    expect(screen.getByText("already read")).toBeDefined();
    expect(screen.queryByText(new RegExp(secret))).toBeNull();
  });
});

describe("Tool results", () => {
  afterEach(cleanup);

  const single = (part: ReturnType<typeof call>) => (
    <NextIntlClientProvider locale="de" messages={deMessages}>
      <ToolCallResult part={computeUntypedToolData(part).part} />
    </NextIntlClientProvider>
  );

  it("uses the dynamic name and keeps input and full output behind disclosure", () => {
    const input = { query: "Samba", limit: 3 };
    const output = {
      result: [
        { name: "Classic", price: 99 },
        { name: "OG", price: 119 },
      ],
      cursor: "next-page",
    };
    render(
      single(call("dynamic-tool", { toolName: "Get_Products", input, output })),
    );
    const header = screen.getByRole("button", {
      name: /Get Products.*Samba.*2 Ergebnisse.*Abgeschlossen/,
    });
    expect(screen.queryByRole("tablist")).toBeNull();
    fireEvent.click(header);
    expect(screen.getByRole("cell", { name: "Classic" })).toBeDefined();
    expect(screen.getByRole("columnheader", { name: "price" })).toBeDefined();
    expect(screen.queryByText(/next-page/)).toBeNull();

    fireEvent.mouseDown(screen.getByRole("tab", { name: "Eingabe" }), {
      button: 0,
    });
    expect(JSON.parse(screen.getByRole("tabpanel").textContent!)).toEqual(
      input,
    );
    expect(
      screen.getByRole("button", { name: "Eingabe kopieren" }),
    ).toBeDefined();
    fireEvent.mouseDown(screen.getByRole("tab", { name: "JSON" }), {
      button: 0,
    });
    expect(JSON.parse(screen.getByRole("tabpanel").textContent!)).toEqual(
      output,
    );
    expect(screen.getByRole("button", { name: "JSON kopieren" })).toBeDefined();
  });

  it("shows links for web results and keeps the full response in JSON", () => {
    const source = {
      title: "Exulu",
      url: "https://example.com/docs",
      snippet: "Documentation",
    };
    const output = {
      result: { search_results: [source], content: "Full text" },
    };
    render(single(call("tool-Internet_Search", { output })));
    fireEvent.click(screen.getByRole("button", { name: /Internet Search/ }));
    expect(
      screen.getByRole("link", { name: source.title }).getAttribute("href"),
    ).toBe(source.url);
    fireEvent.mouseDown(screen.getByRole("tab", { name: "JSON" }), {
      button: 0,
    });
    expect(screen.getByRole("tabpanel").textContent).toContain("Full text");
  });

  it("renders a saved JSON envelope as a result even when serialized", () => {
    const output = JSON.stringify({ result: [{ name: "Samba" }] });
    render(single(call("tool-get_products", { output })));
    fireEvent.click(screen.getByRole("button", { name: /Get products/ }));
    expect(screen.getByRole("cell", { name: "Samba" })).toBeDefined();
  });

  it("shows a nested CRM search as rows while preserving the bridge response", () => {
    const operation = "search_crm_objects";
    const result = JSON.stringify({
      total: 1,
      results: [
        {
          id: "123",
          displayName: "Example",
          properties: {
            hs_object_id: "123",
            name: "Example",
            domain: "example.com",
            createdate: "2026-01-01",
          },
        },
      ],
    });
    const bridge = { tool: operation, result };
    render(
      single(
        call("tool-hubspot_read", {
          input: { tool: operation, arguments: { objectType: "companies" } },
          output: { result: JSON.stringify(bridge) },
        }),
      ),
    );
    fireEvent.click(
      screen.getByRole("button", { name: /Hubspot read.*1 Ergebnis/ }),
    );
    const table = screen.getByRole("table");
    expect(within(table).getByText("Example")).toBeDefined();
    expect(within(table).getByText("example.com")).toBeDefined();
    expect(table.textContent).not.toContain("hs_object_id");
    fireEvent.mouseDown(screen.getByRole("tab", { name: "JSON" }), {
      button: 0,
    });
    expect(JSON.parse(screen.getByRole("tabpanel").textContent!)).toEqual({
      result: bridge,
    });
  });

  it.each(["owners", "objects"])(
    "counts nested %s and renders their rows",
    (field) => {
      const output = {
        result: {
          tool: "read",
          result: JSON.stringify({ [field]: [{ name: "Example" }] }),
        },
      };
      render(single(call("tool-hubspot_read", { output })));
      fireEvent.click(screen.getByRole("button", { name: /1 Ergebnis/ }));
      expect(screen.getByRole("cell", { name: "Example" })).toBeDefined();
    },
  );

  it("distinguishes an empty CRM search from a running call", () => {
    const output = {
      result: { tool: "search", result: '{"total":0,"results":[]}' },
    };
    render(single(call("tool-hubspot_read", { output })));
    fireEvent.click(screen.getByRole("button", { name: /0 Ergebnisse/ }));
    expect(screen.getByRole("tabpanel").textContent).toBe("0 Ergebnisse");
  });

  it("uses the record name and selected properties for large direct object reads", () => {
    const properties = {
      ...Object.fromEntries(
        Array.from({ length: 50 }, (_, i) => [`extra_${i}`, i]),
      ),
      dealname: "Example opportunity",
      dealstage: "Proposal",
      amount: "320",
    };
    const input = { tool: "read_objects", arguments: { objectType: "deals" } };
    const objects = [{ id: "123", archived: false, properties }];
    const output = {
      result: { tool: input.tool, result: JSON.stringify({ objects }) },
    };
    render(single(call("tool-hubspot_read", { input, output })));
    fireEvent.click(
      screen.getByRole("button", { name: /read objects.*deals.*1 Ergebnis/ }),
    );
    const table = screen.getByRole("table");
    expect(within(table).getAllByRole("columnheader")).toHaveLength(4);
    expect(table.textContent).toContain("Example opportunity");
    expect(table.textContent).toContain("Proposal");
    expect(table.textContent).toContain("320");
    expect(table.textContent).not.toContain("extra 49");
  });

  it("keeps non-web URLs inert", () => {
    const output = [{ title: "Read", url: "file:///test" }];
    render(single(call("tool-lookup", { output })));
    fireEvent.click(screen.getByRole("button", { name: /Lookup/ }));
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("does not put arbitrary input fields into a standalone header", () => {
    render(single(call("tool-get_profile", { input: { token: "secret" } })));
    expect(screen.queryByText(/secret/)).toBeNull();
  });

  it("keeps all calls and full commands inspectable when previews are shortened", () => {
    const command = "find " + "directory/".repeat(40) + "file.txt";
    const shell = call("tool-bash", {
      input: { command },
      output: {
        result: JSON.stringify({
          stdout: "one\ntwo",
          stderr: "warning",
          exitCode: 1,
        }),
      },
    });
    renderTrace([
      call("tool-readFile"),
      shell,
      call("tool-bash"),
      call("tool-get_products"),
      call("tool-internet_search"),
    ]);
    expect(screen.getByText("+3")).toBeDefined();
    expect(screen.getByText("1 failed")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: /Tool calls/ }));
    expect(screen.getAllByRole("button")).toHaveLength(6);
    expect(screen.queryByText(/file.txt/)).toBeNull();
    expect(screen.queryByText("warning")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Bash.*find.*Error/ }));
    const result = screen.getByRole("tabpanel").textContent;
    expect(result).toContain(command);
    expect(result).toContain("one\ntwo");
    expect(result).toContain("warning");
    expect(result).toContain("Exit code 1");
  });

  it.each([0, false, null, ""])(
    "distinguishes a completed %j from a running tool",
    (output) => {
      render(single(call("tool-test", { output })));
      fireEvent.click(screen.getByRole("button", { name: /Abgeschlossen/ }));
      expect(screen.getByRole("tabpanel").textContent).toBe(
        output === "" ? "Keine Ausgabe" : String(output),
      );
    },
  );

  it("keeps progress separate from results and shows a failure in place", () => {
    const { rerender } = render(
      single(
        call("tool-export", {
          preliminary: true,
          output: { status: "progress", done: 2, total: 3 },
        }),
      ),
    );
    expect(screen.getByRole("progressbar")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: /Läuft/ }));
    expect(screen.getByRole("tabpanel").textContent).toBe("Läuft");
    expect(screen.queryByRole("tab", { name: "JSON" })).toBeNull();
    rerender(
      single(
        call("tool-export", {
          state: "output-error",
          output: undefined,
          errorText: "Zeitüberschreitung",
        }),
      ),
    );
    expect(screen.getByRole("tabpanel").textContent).toBe("Zeitüberschreitung");
    expect(screen.queryByRole("progressbar")).toBeNull();
  });
});
