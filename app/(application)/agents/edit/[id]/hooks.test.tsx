// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Agent } from "@/types/models/agent";

import { useAgentEditor } from "./hooks";

const mocks = vi.hoisted(() => ({ update: vi.fn() }));

// Only the update mutation matters here; copy and remove are inert.
vi.mock("@apollo/client", async (orig) => ({
  ...(await orig<typeof import("@apollo/client")>()),
  useMutation: (doc: { definitions?: { name?: { value?: string } }[] }) => [
    doc?.definitions?.[0]?.name?.value === "UpdateAgentEditor" ? mocks.update : vi.fn(),
    { loading: false },
  ],
  useQuery: () => ({ data: undefined, loading: false }),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("next-intl", () => ({ useTranslations: () => (key: string) => key }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const agent = {
  id: "a1",
  name: "Agent",
  description: "",
  instructions: "",
  rights_mode: "private",
  session_optimization: null,
} as unknown as Agent;

beforeEach(() => {
  mocks.update.mockReset();
  mocks.update.mockResolvedValue({ data: { agentsUpdateOneById: { item: { id: "a1" } } } });
});
afterEach(cleanup);

describe("useAgentEditor session_optimization", () => {
  it("stages a value, marks dirty and sends it stringified on save", async () => {
    const { result } = renderHook(() => useAgentEditor(agent));
    expect(result.current.sessionOptimization).toBeNull();
    expect(result.current.dirty).toBe(false);

    act(() => result.current.setSessionOptimization({ mode: "excluded" }));
    expect(result.current.dirty).toBe(true);

    await act(async () => {
      await result.current.save();
    });
    expect(mocks.update).toHaveBeenCalledTimes(1);
    expect(mocks.update.mock.calls[0][0].variables.session_optimization).toBe(
      '{"mode":"excluded"}',
    );
    // The save re-snapshots, so the saved value is no longer dirty.
    expect(result.current.dirty).toBe(false);
  });

  it("sends null for 'follow the instance'", async () => {
    const { result } = renderHook(() => useAgentEditor(agent));
    await act(async () => {
      await result.current.save();
    });
    expect(mocks.update.mock.calls[0][0].variables.session_optimization).toBeNull();
  });

  it("discard restores the stored value and clears dirty", () => {
    const { result } = renderHook(() => useAgentEditor(agent));
    act(() => result.current.setSessionOptimization({ mode: "own", measures: {} }));
    expect(result.current.dirty).toBe(true);
    act(() => result.current.discard());
    expect(result.current.sessionOptimization).toBeNull();
    expect(result.current.dirty).toBe(false);
  });
});

describe("useAgentEditor legacy web search entry", () => {
  const legacy = {
    ...agent,
    tools: [{ id: "internet_search", type: "function", name: "Web search", config: [{ name: "perplexity_api_key", type: "variable", variable: "my_key" }] }],
  } as unknown as Agent;

  it("moves the old key row to api_key, adds the provider, and is not dirty on load", () => {
    const { result } = renderHook(() => useAgentEditor(legacy));
    expect(result.current.tools[0]!.config).toEqual([
      { name: "api_key", type: "variable", variable: "my_key" },
      { name: "provider", type: "string", variable: "perplexity" },
    ]);
    expect(result.current.dirty).toBe(false);
  });
});
