import { describe, expect, it } from "vitest";

import {
  expandUngroupableUnits,
  GROUPING_EXCLUDED_TOOL_TYPES,
  groupRenderUnits,
  traceRenderUnits,
  type RenderUnit,
} from "./message-renderer-tool-groups";

const tool = (type: string, overrides: Record<string, unknown> = {}) =>
  ({
    type,
    toolCallId: `call-${Math.random().toString(36).slice(2, 8)}`,
    state: "output-available",
    input: {},
    ...overrides,
  }) as any;

const stepStart = () => ({ type: "step-start" }) as any;
const text = (value: string) => ({ type: "text", text: value }) as any;

/** Shorthand for asserting the shape of a unit list. */
const shape = (units: RenderUnit[]) =>
  units.map((u) =>
    u.kind === "part"
      ? `part:${(u.part as any).type}`
      : u.kind === "tool-group"
        ? `group:${u.type}x${u.parts.length}`
        : `trace:${u.parts.length}`,
  );

describe("groupRenderUnits", () => {
  it("returns single parts untouched", () => {
    const parts = [stepStart(), text("hi"), tool("tool-jira_get_issue")];
    expect(shape(groupRenderUnits(parts))).toEqual([
      "part:step-start",
      "part:text",
      "part:tool-jira_get_issue",
    ]);
  });

  it("preserves the original part index so renderer keys stay stable", () => {
    const parts = [stepStart(), text("hi"), tool("tool-a")];
    const units = groupRenderUnits(parts);
    expect(units.map((u) => (u.kind === "part" ? u.index : u.startIndex))).toEqual([0, 1, 2]);
  });

  it("collapses a run of identical consecutive tool parts", () => {
    const parts = [
      stepStart(),
      tool("tool-jira_get_issue"),
      tool("tool-jira_get_issue"),
      tool("tool-jira_get_issue"),
    ];
    expect(shape(groupRenderUnits(parts))).toEqual([
      "part:step-start",
      "group:tool-jira_get_issuex3",
    ]);
  });

  it("carries every part of the run, in order, into the group", () => {
    const a = tool("tool-jira_get_issue", { input: { issueKey: "A-1" } });
    const b = tool("tool-jira_get_issue", { input: { issueKey: "A-2" } });
    const units = groupRenderUnits([a, b]);
    expect(units).toHaveLength(1);
    const group = units[0];
    if (group.kind !== "tool-group") throw new Error("expected a group");
    expect(group.parts).toEqual([a, b]);
    expect(group.startIndex).toBe(0);
  });

  it("does not group a run of two different tool types", () => {
    const parts = [tool("tool-jira_get_issue"), tool("tool-jira_search_issues")];
    expect(shape(groupRenderUnits(parts))).toEqual([
      "part:tool-jira_get_issue",
      "part:tool-jira_search_issues",
    ]);
  });

  it("does not group across a step boundary", () => {
    const parts = [
      stepStart(),
      tool("tool-bash"),
      stepStart(),
      tool("tool-bash"),
    ];
    expect(shape(groupRenderUnits(parts))).toEqual([
      "part:step-start",
      "part:tool-bash",
      "part:step-start",
      "part:tool-bash",
    ]);
  });

  it("does not group across an interleaved text part", () => {
    const parts = [tool("tool-bash"), text("thinking"), tool("tool-bash")];
    expect(shape(groupRenderUnits(parts))).toEqual([
      "part:tool-bash",
      "part:text",
      "part:tool-bash",
    ]);
  });

  it("groups two separate runs of the same tool independently", () => {
    const parts = [
      tool("tool-a"),
      tool("tool-a"),
      text("between"),
      tool("tool-a"),
      tool("tool-a"),
      tool("tool-a"),
    ];
    expect(shape(groupRenderUnits(parts))).toEqual([
      "group:tool-ax2",
      "part:text",
      "group:tool-ax3",
    ]);
  });

  it.each(GROUPING_EXCLUDED_TOOL_TYPES)(
    "never groups %s (it has a bespoke renderer)",
    (excluded) => {
      const parts = [tool(excluded), tool(excluded), tool(excluded)];
      expect(shape(groupRenderUnits(parts))).toEqual([
        `part:${excluded}`,
        `part:${excluded}`,
        `part:${excluded}`,
      ]);
    },
  );

  // The it.each above is driven BY the list, so it cannot notice an entry
  // that is missing from it. These three are named outright because losing
  // them is silent and costly: tool-memory_* parts render as MemoryCard,
  // which replaces the generic approval card on purpose — the card is the
  // consent, with no "Allow for this chat". Grouped, a memory write would get
  // that button back, and consecutive pending `memory_remember` parts would
  // also lose their shared "Save all" stack.
  it.each(["tool-memory_remember", "tool-memory_update", "tool-memory_forget"])(
    "keeps %s out of grouping, so MemoryCard stays the consent surface",
    (type) => {
      expect(GROUPING_EXCLUDED_TOOL_TYPES).toContain(type);
      expect(shape(groupRenderUnits([tool(type), tool(type)]))).toEqual([
        `part:${type}`,
        `part:${type}`,
      ]);
    },
  );

  it("keeps the Sidekick's settings change out of grouping", () => {
    expect(GROUPING_EXCLUDED_TOOL_TYPES).toContain("tool-sidekick_settings_set");
  });

  it.each(["tool-sidekick_integration_decide", "tool-run_skill_action"])(
    "keeps %s out of grouping: each call is its own consent, never a batch",
    (type) => {
      expect(GROUPING_EXCLUDED_TOOL_TYPES).toContain(type);
      expect(shape(groupRenderUnits([tool(type), tool(type)]))).toEqual([`part:${type}`, `part:${type}`]);
    },
  );

  it.each(["tool-sidekick_connector_propose", "tool-sidekick_connector_review", "tool-sidekick_connector_remove"])(
    "keeps %s out of grouping: each connector card is its own consent",
    (type) => {
      expect(GROUPING_EXCLUDED_TOOL_TYPES).toContain(type);
      expect(shape(groupRenderUnits([tool(type), tool(type)]))).toEqual([`part:${type}`, `part:${type}`]);
    },
  );

  it("never groups context_search tools regardless of prefix", () => {
    const parts = [
      tool("tool-agentic_context_search"),
      tool("tool-agentic_context_search"),
    ];
    expect(shape(groupRenderUnits(parts))).toEqual([
      "part:tool-agentic_context_search",
      "part:tool-agentic_context_search",
    ]);
  });

  it("matches excluded types case-insensitively", () => {
    const parts = [tool("tool-TODO_WRITE"), tool("tool-TODO_WRITE")];
    expect(shape(groupRenderUnits(parts))).toEqual([
      "part:tool-TODO_WRITE",
      "part:tool-TODO_WRITE",
    ]);
  });

  it("never groups non-tool parts of the same type", () => {
    const parts = [text("one"), text("two"), text("three")];
    expect(shape(groupRenderUnits(parts))).toEqual([
      "part:text",
      "part:text",
      "part:text",
    ]);
  });

  it("does not group dynamic-tool parts, whose type says nothing about the tool", () => {
    const parts = [tool("dynamic-tool"), tool("dynamic-tool")];
    expect(shape(groupRenderUnits(parts))).toEqual([
      "part:dynamic-tool",
      "part:dynamic-tool",
    ]);
  });

  it("groups regardless of the members' states (approval and terminal alike)", () => {
    const parts = [
      tool("tool-a", { state: "approval-requested" }),
      tool("tool-a", { state: "approval-requested" }),
    ];
    const units = groupRenderUnits(parts);
    expect(units).toHaveLength(1);
    expect(units[0].kind).toBe("tool-group");
  });

  it("handles an empty or nullish part list", () => {
    expect(groupRenderUnits([])).toEqual([]);
    expect(groupRenderUnits(undefined)).toEqual([]);
  });

  it("returns a stable result for the 20-call jira fan-out (session 131113e2)", () => {
    const parts = [
      stepStart(),
      ...Array.from({ length: 20 }, (_, n) =>
        tool("tool-jira_get_issue", { input: { issueKey: `MEVAKIPI-${n + 1}` } }),
      ),
      stepStart(),
      tool("tool-writeFile"),
      stepStart(),
      tool("tool-bash"),
      stepStart(),
      tool("tool-bash"),
      stepStart(),
      text("Ich habe alle 20 Jira-Tickets …"),
    ];
    expect(shape(groupRenderUnits(parts))).toEqual([
      "part:step-start",
      "group:tool-jira_get_issuex20",
      "part:step-start",
      "part:tool-writeFile",
      "part:step-start",
      "part:tool-bash",
      "part:step-start",
      "part:tool-bash",
      "part:step-start",
      "part:text",
    ]);
  });
});

describe("expandUngroupableUnits", () => {
  const groupOf = (n: number, type = "tool-a"): RenderUnit[] =>
    groupRenderUnits(Array.from({ length: n }, () => tool(type)));

  it("keeps a group whose every member is groupable", () => {
    const units = expandUngroupableUnits(groupOf(3), () => true);
    expect(shape(units)).toEqual(["group:tool-ax3"]);
  });

  it("expands a group back to individual parts when one member is not", () => {
    const units = expandUngroupableUnits(groupOf(3), (_part, index) => index !== 1);
    expect(shape(units)).toEqual(["part:tool-a", "part:tool-a", "part:tool-a"]);
  });

  it("restores each expanded part's original index", () => {
    const parts = [stepStart(), tool("tool-a"), tool("tool-a"), text("end")];
    const units = expandUngroupableUnits(groupRenderUnits(parts), () => false);
    expect(units.map((u) => (u.kind === "part" ? u.index : u.startIndex))).toEqual([
      0, 1, 2, 3,
    ]);
  });

  it("passes the part's absolute index to the predicate, not its offset", () => {
    const parts = [stepStart(), stepStart(), tool("tool-a"), tool("tool-a")];
    const seen: number[] = [];
    expandUngroupableUnits(groupRenderUnits(parts), (_part, index) => {
      seen.push(index);
      return true;
    });
    expect(seen).toEqual([2, 3]);
  });

  it("leaves non-group units alone without consulting the predicate", () => {
    const parts = [stepStart(), text("hi"), tool("tool-a")];
    const units = expandUngroupableUnits(groupRenderUnits(parts), () => {
      throw new Error("predicate must not run for single parts");
    });
    expect(shape(units)).toEqual(["part:step-start", "part:text", "part:tool-a"]);
  });

  it("short-circuits: stops asking once a member fails", () => {
    let calls = 0;
    expandUngroupableUnits(groupOf(10), () => {
      calls += 1;
      return false;
    });
    expect(calls).toBe(1);
  });

  it("expands every group independently", () => {
    const parts = [
      tool("tool-a"),
      tool("tool-a"),
      text("between"),
      tool("tool-b"),
      tool("tool-b"),
    ];
    const units = expandUngroupableUnits(
      groupRenderUnits(parts),
      (part) => (part as any).type !== "tool-b",
    );
    expect(shape(units)).toEqual([
      "group:tool-ax2",
      "part:text",
      "part:tool-b",
      "part:tool-b",
    ]);
  });
});

/**
 * The sequential case: an agent loop calls one tool per step — Bash, then a
 * Hubspot list, then Bash again, then four Hubspot reads — and every call is
 * its own step, so the same-type grouping above never fires and the user
 * scrolls past eight stacked "Completed" cards before the answer.
 */
describe("traceRenderUnits", () => {
  const anyPart = () => true;
  const trace = (parts: any[], isGroupable: (part: any, index: number) => boolean = anyPart) =>
    traceRenderUnits(groupRenderUnits(parts), isGroupable);

  it("merges consecutive calls of different tools across step boundaries into one trace", () => {
    const parts = [
      stepStart(),
      tool("tool-bash"),
      stepStart(),
      tool("tool-hubspot_list_tools"),
      stepStart(),
      tool("tool-hubspot_read"),
      stepStart(),
      tool("tool-hubspot_read"),
    ];
    const units = trace(parts);
    expect(shape(units)).toEqual(["trace:4"]);
    const unit = units[0] as Extract<RenderUnit, { kind: "tool-trace" }>;
    expect(unit.parts.map((p: any) => p.type)).toEqual([
      "tool-bash",
      "tool-hubspot_list_tools",
      "tool-hubspot_read",
      "tool-hubspot_read",
    ]);
    expect(unit.startIndex).toBe(0);
    expect(unit.endIndex).toBe(7);
  });

  it("leaves a lone tool call exactly as it was", () => {
    const parts = [stepStart(), tool("tool-bash"), text("done")];
    expect(shape(trace(parts))).toEqual(["part:step-start", "part:tool-bash", "part:text"]);
  });

  it("ends the run at a text part and starts a new one after it", () => {
    const parts = [tool("tool-a"), tool("tool-b"), text("so far"), tool("tool-c"), tool("tool-d")];
    expect(shape(trace(parts))).toEqual(["trace:2", "part:text", "trace:2"]);
  });

  it("ends the run at a reasoning part so the reasoning stays visible in place", () => {
    const reasoning = { type: "reasoning", text: "thinking" } as any;
    const parts = [tool("tool-a"), reasoning, tool("tool-b"), tool("tool-c")];
    expect(shape(trace(parts))).toEqual(["part:tool-a", "part:reasoning", "trace:2"]);
  });

  it("flattens a same-type parallel group into the trace's calls", () => {
    const parts = [tool("tool-a"), tool("tool-a"), tool("tool-a"), stepStart(), tool("tool-b")];
    const units = trace(parts);
    expect(shape(units)).toEqual(["trace:4"]);
  });

  it("keeps a pending approval out of the trace and splits around it", () => {
    const parts = [
      tool("tool-a"),
      tool("tool-b", { state: "approval-requested", approval: { id: "ap-1" } }),
      tool("tool-c"),
      tool("tool-d"),
    ];
    expect(shape(trace(parts))).toEqual(["part:tool-a", "part:tool-b", "trace:2"]);
  });

  it("never absorbs a tool with a bespoke renderer", () => {
    const parts = [tool("tool-a"), tool("tool-memory_remember"), tool("tool-b")];
    expect(shape(trace(parts))).toEqual(["part:tool-a", "part:tool-memory_remember", "part:tool-b"]);
  });

  it("keeps a finished create_project call out of a trace, so its project link stays visible", () => {
    const parts = [tool("tool-a"), tool("tool-create_project"), tool("tool-b"), tool("tool-c")];
    expect(shape(trace(parts))).toEqual(["part:tool-a", "part:tool-create_project", "trace:2"]);
  });

  it("respects the caller's output-shape check, splitting around the member that fails it", () => {
    const image = tool("tool-image_generation");
    const parts = [tool("tool-a"), tool("tool-b"), image, tool("tool-c")];
    const units = trace(parts, (part) => part !== image);
    expect(shape(units)).toEqual(["trace:2", "part:tool-image_generation", "part:tool-c"]);
  });

  it("includes dynamic-tool parts, which the same-type grouping cannot", () => {
    const parts = [tool("dynamic-tool", { toolName: "bash" }), tool("tool-a")];
    expect(shape(trace(parts))).toEqual(["trace:2"]);
  });

  it("passes non-tool units through untouched", () => {
    const parts = [text("hi"), stepStart(), { type: "file", url: "x" } as any];
    expect(shape(trace(parts))).toEqual(["part:text", "part:step-start", "part:file"]);
  });

  // Found in the first real run against HubSpot: the Sidekick saved the app
  // details and then listed the tools, which answered with a Connect button.
  // Both folded into a closed "Tool calls · 2" trace and the button was never seen.
  it("keeps a result with a Connect button out of a trace", () => {
    const connect = tool("tool-sidekick_connector_tools", {
      output: { result: "not connected yet", oauth: { authorizationUrl: "https://provider.example/authorize" } },
    });
    const parts = [stepStart(), tool("tool-a"), stepStart(), connect, stepStart(), tool("tool-b")];
    expect(shape(trace(parts))).toEqual([
      "part:step-start",
      "part:tool-a",
      "part:step-start",
      "part:tool-sidekick_connector_tools",
      "part:step-start",
      "part:tool-b",
    ]);
  });

  it("keeps a result that asks for a key or value out of a trace", () => {
    const ask = tool("tool-moco_read", { output: { result: null, credentialRequest: { fields: [] } } });
    expect(shape(trace([tool("tool-a"), ask]))).toEqual(["part:tool-a", "part:tool-moco_read"]);
  });

  it.each(["connector_refused", "connector_unavailable"])(
    "keeps a connector call that answered %s out of a trace",
    (type) => {
      const refused = tool("tool-hubspot_create_note", { output: { type, result: "waits for review" } });
      expect(shape(trace([tool("tool-a"), tool("tool-b"), refused]))).toEqual([
        "trace:2",
        "part:tool-hubspot_create_note",
      ]);
    },
  );

  it("keeps the saved app details of a connector out of a trace", () => {
    const parts = [tool("tool-a"), tool("tool-sidekick_connector_app"), tool("tool-b")];
    expect(shape(trace(parts))).toEqual(["part:tool-a", "part:tool-sidekick_connector_app", "part:tool-b"]);
  });

  it("still traces a finished call with an ordinary result", () => {
    const parts = [tool("tool-a", { output: { result: "ok" } }), tool("tool-b", { output: "text" })];
    expect(shape(trace(parts))).toEqual(["trace:2"]);
  });
});

describe("parse_document grouping", () => {
  const read = (overrides: Record<string, unknown> = {}) =>
    tool("tool-parse_document", { output: { content: "x" }, ...overrides });
  const running = () =>
    read({ state: "output-available", preliminary: true, output: { status: "reading" } });
  const search = () => tool("tool-search");
  const trace = (parts: any[]) =>
    traceRenderUnits(groupRenderUnits(parts), () => true);

  it("groups 20 finished reads into one group", () => {
    const parts = Array.from({ length: 20 }, () => read());
    expect(shape(groupRenderUnits(parts))).toEqual(["group:tool-parse_documentx20"]);
  });

  it("traces search, parse, search, parse, search into one trace of 5", () => {
    const parts = [search(), read(), search(), read({ state: "output-error" }), search()];
    expect(shape(trace(parts))).toEqual(["trace:5"]);
  });

  it("leaves a running read standalone after a group of finished reads", () => {
    const parts = [read(), read(), read(), running()];
    expect(shape(groupRenderUnits(parts))).toEqual([
      "group:tool-parse_documentx3",
      "part:tool-parse_document",
    ]);
  });

  it.each([
    ["input-streaming", {}],
    ["input-available", {}],
  ])("keeps a %s read standalone", (state, extra) => {
    expect(shape(groupRenderUnits([read({ state, ...extra }), read({ state, ...extra })]))).toEqual([
      "part:tool-parse_document",
      "part:tool-parse_document",
    ]);
  });

  it("keeps an aborted preliminary read standalone inside a trace run", () => {
    expect(shape(trace([search(), running(), search()]))).toEqual([
      "part:tool-search",
      "part:tool-parse_document",
      "part:tool-search",
    ]);
  });
});

describe("generic tool progress grouping", () => {
  const ingest = (overrides: Record<string, unknown> = {}) => tool("tool-ingest_document", overrides);
  const progressing = () =>
    ingest({ preliminary: true, output: { status: "progress", label: "Lines", done: 1, total: 4 } });

  it("keeps a dynamic tool's progress visible beside other calls", () => {
    const live = { ...progressing(), type: "dynamic-tool", toolName: "ingest" };
    expect(shape(traceRenderUnits(groupRenderUnits([tool("tool-search"), live]), () => true))).toEqual([
      "part:tool-search",
      "part:dynamic-tool",
    ]);
  });

  it("keeps a tool that is showing progress standalone, out of groups and traces", () => {
    expect(shape(groupRenderUnits([ingest(), ingest(), progressing()]))).toEqual([
      "group:tool-ingest_documentx2",
      "part:tool-ingest_document",
    ]);
    expect(shape(traceRenderUnits(groupRenderUnits([tool("tool-search"), progressing(), tool("tool-search")]), () => true))).toEqual([
      "part:tool-search",
      "part:tool-ingest_document",
      "part:tool-search",
    ]);
  });
});
