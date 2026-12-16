// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import * as React from "react";
import { afterEach, describe, expect, test, vi } from "vitest";

const query = vi.fn();
vi.mock("@apollo/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@apollo/client")>();
  return { ...actual, useApolloClient: () => ({ query }) };
});
vi.mock("next/navigation", () => ({ usePathname: () => "/agents/edit/a1" }));

import { ConfigContext, type ConfigContextType } from "@/components/shell/config-context";
import { SidekickProvider, useSidekick } from "@/components/sidekick/sidekick-provider";
import en from "@/messages/en.json";
import type { Agent } from "@/types/models/agent";

import { useSidekickEditorSync } from "./use-sidekick-sync";

const CONFIG = {
  backend: "http://backend",
  sidekick: { enabled: true, recommendedModel: null, agentId: "sk-agent" },
} as unknown as ConfigContextType;
const ADMIN = { id: 1, super_admin: true, role: { name: "admin", agents: "write" } };

function Wrapper({ children }: { children: React.ReactNode }) {
  return (
    <NextIntlClientProvider locale="en" messages={en}>
      <ConfigContext.Provider value={CONFIG}>
        <SidekickProvider user={ADMIN}>{children}</SidekickProvider>
      </ConfigContext.Provider>
    </NextIntlClientProvider>
  );
}

const AGENT = { id: "a1", name: "Support" } as Agent;

function setup(dirty: boolean) {
  const onLoaded = vi.fn();
  const save = vi.fn();
  const discard = vi.fn();
  const hook = renderHook(
    ({ isDirty }: { isDirty: boolean }) => ({
      sync: useSidekickEditorSync({ agent: AGENT, dirty: isDirty, save, discard, onLoaded }),
      sidekick: useSidekick(),
    }),
    { wrapper: Wrapper, initialProps: { isDirty: dirty } },
  );
  return { ...hook, onLoaded, save, discard };
}

afterEach(() => {
  cleanup();
  query.mockReset();
  vi.restoreAllMocks();
});

describe("useSidekickEditorSync", () => {
  test("registers the agent on screen and its unsaved edits with Save and Discard", () => {
    const { result, save } = setup(true);
    expect(result.current.sidekick.entity).toEqual({ type: "agent", id: "a1", label: "Support" });
    expect(result.current.sidekick.dirty).toEqual([{ type: "agent", id: "a1" }]);
    void result.current.sidekick.getDirtyActions({ type: "agent", id: "a1" })?.save?.();
    expect(save).toHaveBeenCalledTimes(1);
  });

  test("a change to this agent reloads it when the form is clean", async () => {
    const fresh = { id: "a1", name: "Support v2" };
    query.mockResolvedValue({ data: { agentById: fresh } });
    const { result, onLoaded } = setup(false);
    act(() => result.current.sidekick.emitChanged({ type: "agent", id: "a1" }));
    await waitFor(() => expect(onLoaded).toHaveBeenCalledWith(fresh));
    expect(query.mock.calls[0][0]).toMatchObject({ variables: { id: "a1" }, fetchPolicy: "network-only" });
    expect(result.current.sync.changedInBackground).toBe(false);
  });

  test("a change to another agent is ignored", () => {
    const { result } = setup(false);
    act(() => result.current.sidekick.emitChanged({ type: "agent", id: "other" }));
    act(() => result.current.sidekick.emitChanged({ type: "skill", id: "a1" }));
    expect(query).not.toHaveBeenCalled();
  });

  test("edits typed while the automatic reload is in flight are kept, and the notice shows", async () => {
    let resolve!: (value: unknown) => void;
    query.mockReturnValue(new Promise((r) => (resolve = r)));
    const { result, rerender, onLoaded } = setup(false);
    act(() => result.current.sidekick.emitChanged({ type: "agent", id: "a1" }));
    expect(query).toHaveBeenCalledTimes(1);

    rerender({ isDirty: true });
    await act(async () => resolve({ data: { agentById: { id: "a1", name: "Support v2" } } }));

    expect(onLoaded).not.toHaveBeenCalled();
    expect(result.current.sync.changedInBackground).toBe(true);
  });

  test("a failed automatic reload on a clean form offers a retry, not a warning about lost edits", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    query.mockRejectedValue(new Error("offline"));
    const { result } = setup(false);
    await act(async () => result.current.sidekick.emitChanged({ type: "agent", id: "a1" }));
    await waitFor(() => expect(result.current.sync.loadFailed).toBe(true));
    expect(result.current.sync.changedInBackground).toBe(false);
  });

  test("with unsaved edits the change is reported, not loaded, until the user reloads", async () => {
    const fresh = { id: "a1", name: "Support v2" };
    query.mockResolvedValue({ data: { agentById: fresh } });
    const { result, onLoaded } = setup(true);
    act(() => result.current.sidekick.emitChanged({ type: "agent", id: "a1" }));
    expect(query).not.toHaveBeenCalled();
    expect(result.current.sync.changedInBackground).toBe(true);

    await act(() => result.current.sync.reload());
    expect(onLoaded).toHaveBeenCalledWith(fresh);
    expect(result.current.sync.changedInBackground).toBe(false);
  });
});
