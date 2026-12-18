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

const ROW = { id: "11111111-1111-4111-8111-111111111111", type: "connector", name: "connector", config: [{ name: "tools", type: "string", value: "list_issues,create_issue" }] };
const OTHER = { id: "22222222-2222-4222-8222-222222222222", type: "connector", name: "connector", config: [{ name: "tools", type: "string", value: "a" }] };
const agent = {
  id: "a1",
  name: "Agent",
  description: "",
  instructions: "",
  rights_mode: "private",
  tools: JSON.stringify([ROW, { id: "internet_search", type: "function", name: "internet_search", config: [] }, OTHER]),
  session_optimization: null,
} as unknown as Agent;

beforeEach(() => {
  mocks.update.mockReset();
  mocks.update.mockResolvedValue({ data: { agentsUpdateOneById: { item: { id: "a1" } } } });
});
afterEach(cleanup);

describe("useAgentEditor with connector rows", () => {
  it("saves a connector row with its tools value exactly as it came", async () => {
    const { result } = renderHook(() => useAgentEditor(agent));
    expect(result.current.dirty).toBe(false);
    act(() => result.current.setTools(result.current.tools.filter((t) => t.id !== OTHER.id)));
    await act(async () => {
      await result.current.save();
    });
    const sent = JSON.parse(mocks.update.mock.calls[0][0].variables.tools);
    expect(sent.find((t: { id: string }) => t.id === ROW.id)).toEqual(ROW);
    expect(sent.some((t: { id: string }) => t.id === OTHER.id)).toBe(false);
  });

  it("an untouched save keeps both connector rows byte for byte", async () => {
    const { result } = renderHook(() => useAgentEditor(agent));
    act(() => result.current.setSessionOptimization({ mode: "excluded" }));
    await act(async () => {
      await result.current.save();
    });
    const sent = JSON.parse(mocks.update.mock.calls[0][0].variables.tools);
    expect(sent.filter((t: { type: string }) => t.type === "connector")).toEqual([ROW, OTHER]);
  });
});
