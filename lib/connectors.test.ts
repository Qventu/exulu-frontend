// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ request: vi.fn(), token: "tok-a" }));
vi.mock("@/lib/api/client", () => ({ request: mocks.request, getToken: async () => mocks.token }));

import {
  changingConnectorToolForPart,
  connectorLabel,
  connectorNameForConnect,
  connectorsCacheKey,
  connectorToolForPart,
  loadConnectors,
  parseConnectorsResponse,
  resetConnectorsCache,
  useConnectors,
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
  mocks.token = "tok-a";
});
afterEach(cleanup);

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

describe("loadConnectors per user", () => {
  it("does not serve one person's list to the next one signed in", async () => {
    mocks.request.mockResolvedValue(body);
    await loadConnectors();
    mocks.token = "tok-b";
    await loadConnectors();
    expect(mocks.request).toHaveBeenCalledTimes(2);
  });
});

describe("connectorsCacheKey", () => {
  it("never is the session token itself, is stable for one token and differs between tokens", () => {
    const token = "eyJhbGciOiJIUzI1NiJ9.payload.signature";
    expect(connectorsCacheKey(token)).not.toContain(token);
    expect(connectorsCacheKey(token)).not.toContain("signature");
    expect(connectorsCacheKey(token)).toBe(connectorsCacheKey(token));
    expect(connectorsCacheKey(token)).not.toBe(connectorsCacheKey(`${token}x`));
    expect(connectorsCacheKey(null)).toBeNull();
  });
});

describe("changingConnectorToolForPart", () => {
  const list = parseConnectorsResponse(body);
  it("is the connector tool only when it changes data", () => {
    expect(changingConnectorToolForPart(list, "tool-tracker_create_issue")?.tool.name).toBe("create_issue");
    expect(changingConnectorToolForPart(list, "tool-tracker_list_issues")).toBeNull();
    expect(changingConnectorToolForPart(list, "tool-bash")).toBeNull();
  });
});

describe("connectorNameForConnect", () => {
  const list = parseConnectorsResponse(body);
  it("prefers the output's connector, then the Sidekick call's connector, then the tool's connector", () => {
    expect(connectorNameForConnect({ type: "tool-sidekick_connector_tools", input: { connector: "x" }, output: { connector: { name: "crm" } } }, list)).toBe("crm");
    expect(connectorNameForConnect({ type: "tool-sidekick_connector_test", input: { connector: "crm" }, output: { result: "r" } }, list)).toBe("crm");
    expect(connectorNameForConnect({ type: "tool-tracker_create_issue", input: { connector: "nope" }, output: { result: "r" } }, list)).toBe("tracker");
    expect(connectorNameForConnect({ type: "tool-other", output: { result: "r" } }, list)).toBeNull();
  });
});

describe("useConnectors", () => {
  it("is loading, then ready with the list", async () => {
    mocks.request.mockResolvedValue(body);
    const { result } = renderHook(() => useConnectors(true, 0));
    expect(result.current.status).toBe("loading");
    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(result.current.list).toHaveLength(1);
  });

  it("does nothing, and is ready with no list, when not enabled (guests)", () => {
    const { result } = renderHook(() => useConnectors(false, 0));
    expect(result.current).toEqual({ list: [], status: "ready" });
    expect(mocks.request).not.toHaveBeenCalled();
  });

  it("is failed after an error and tries again when the retry key changes", async () => {
    mocks.request.mockRejectedValueOnce(new Error("500"));
    const { result, rerender } = renderHook(({ k }) => useConnectors(true, k), { initialProps: { k: 0 } });
    await waitFor(() => expect(result.current.status).toBe("failed"));
    mocks.request.mockResolvedValue(body);
    rerender({ k: 1 });
    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(result.current.list).toHaveLength(1);
  });

  it("keeps the last good list when a later request fails", async () => {
    mocks.request.mockResolvedValueOnce(body);
    const { result, rerender } = renderHook(({ k }) => useConnectors(true, k), { initialProps: { k: 0 } });
    await waitFor(() => expect(result.current.status).toBe("ready"));
    resetConnectorsCache();
    mocks.request.mockRejectedValue(new Error("500"));
    await act(async () => rerender({ k: 1 }));
    await waitFor(() => expect(mocks.request).toHaveBeenCalledTimes(2));
    expect(result.current.status).toBe("ready");
    expect(result.current.list).toHaveLength(1);
  });
});
