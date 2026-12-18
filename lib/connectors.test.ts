import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock("@/lib/api/client", () => ({ request: mocks.request }));

import {
  connectorLabel,
  connectorToolForPart,
  loadConnectors,
  parseConnectorsResponse,
  resetConnectorsCache,
} from "./connectors";

const body = {
  ok: true,
  connectors: [
    {
      id: "c1",
      name: "tracker",
      description: "Issues",
      ready: true,
      connected: true,
      tools: [
        { toolName: "tracker_create_issue", name: "create_issue", description: "Creates an issue", changesData: true },
        { toolName: "tracker_list_issues", name: "list_issues", description: "Lists", changesData: false },
      ],
    },
  ],
};

beforeEach(() => {
  resetConnectorsCache();
  mocks.request.mockReset();
});

describe("parseConnectorsResponse", () => {
  it("reads connectors and keeps only well-formed tools", () => {
    const list = parseConnectorsResponse({
      ok: true,
      connectors: [{ id: "c1", name: "t", description: "", ready: true, connected: false, tools: [{ toolName: "t_x", name: "x", description: "d", changesData: true }, { nope: 1 }] }, { id: 5 }],
    });
    expect(list).toHaveLength(1);
    expect(list[0]!.tools).toEqual([{ toolName: "t_x", name: "x", description: "d", changesData: true }]);
  });
  it("returns [] for anything else", () => {
    expect(parseConnectorsResponse(null)).toEqual([]);
    expect(parseConnectorsResponse({ ok: true, connectors: "x" })).toEqual([]);
  });
});

describe("connectorToolForPart", () => {
  const list = parseConnectorsResponse(body);
  it("finds the connector and tool by the part type", () => {
    const found = connectorToolForPart(list, "tool-tracker_create_issue");
    expect(found?.connector.name).toBe("tracker");
    expect(found?.tool.description).toBe("Creates an issue");
  });
  it("is null for another tool, a missing list or a bare name", () => {
    expect(connectorToolForPart(list, "tool-bash")).toBeNull();
    expect(connectorToolForPart([], "tool-tracker_create_issue")).toBeNull();
    expect(connectorToolForPart(list, "tracker_create_issue")).toBeNull();
    expect(connectorToolForPart(list, undefined)).toBeNull();
  });
});

describe("connectorLabel", () => {
  it("uses the name from the list and falls back to Connector plus a short id", () => {
    const list = parseConnectorsResponse(body);
    expect(connectorLabel(list, "c1", "Connector")).toBe("tracker");
    expect(connectorLabel(list, "9f8e7d6c-1111-4111-8111-111111111111", "Connector")).toBe("Connector 9f8e7d6c");
  });
});

describe("loadConnectors", () => {
  it("fetches once for concurrent callers and serves the cache afterwards", async () => {
    mocks.request.mockResolvedValue(body);
    const [a, b] = await Promise.all([loadConnectors(), loadConnectors()]);
    await loadConnectors();
    expect(mocks.request).toHaveBeenCalledTimes(1);
    expect(mocks.request).toHaveBeenCalledWith("/connectors", "GET");
    expect(a).toEqual(b);
    expect(a).toHaveLength(1);
  });
  it("rejects on failure and tries again next time", async () => {
    mocks.request.mockRejectedValueOnce(new Error("401"));
    await expect(loadConnectors()).rejects.toThrow();
    mocks.request.mockResolvedValue(body);
    expect(await loadConnectors()).toHaveLength(1);
  });
});
