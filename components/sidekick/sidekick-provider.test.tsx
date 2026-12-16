// @vitest-environment jsdom
import { act, cleanup, render, renderHook, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import * as React from "react";
import { afterEach, describe, expect, test, vi } from "vitest";

import {
  ConfigContext,
  type ConfigContextType,
} from "@/components/shell/config-context";
import enMessages from "@/messages/en.json";
import type { SidekickEntity } from "@/lib/sidekick/types";

import {
  SidekickProvider,
  useSidekick,
  useSidekickDirty,
  useSidekickPage,
} from "./sidekick-provider";

const nav = vi.hoisted(() => ({ pathname: "/agents/agent-7" }));
vi.mock("next/navigation", () => ({
  usePathname: () => nav.pathname,
}));

const CONFIG = {
  backend: "http://backend",
  sidekick: { enabled: true, recommendedModel: null, agentId: "sk-agent" },
} as unknown as ConfigContextType;

const ADMIN = { id: 1, super_admin: true, role: { name: "admin", agents: "write" } };

function Wrapper({
  children,
  config = CONFIG,
  user = ADMIN,
}: {
  children: React.ReactNode;
  config?: ConfigContextType;
  user?: typeof ADMIN | undefined;
}) {
  return (
    <NextIntlClientProvider locale="en" messages={enMessages}>
      <ConfigContext.Provider value={config}>
        <SidekickProvider user={user}>{children}</SidekickProvider>
      </ConfigContext.Provider>
    </NextIntlClientProvider>
  );
}

afterEach(() => {
  cleanup();
  nav.pathname = "/agents/agent-7";
  vi.restoreAllMocks();
  try {
    window.localStorage.clear();
  } catch {
    // a test replaced localStorage with a throwing one
  }
});

describe("SidekickProvider", () => {
  test("is available with the licence, an eligible user and an agent id", () => {
    const { result } = renderHook(() => useSidekick(), { wrapper: Wrapper });
    expect(result.current.available).toBe(true);
    expect(result.current.agentId).toBe("sk-agent");
  });

  test("is not available without an agent id or without the licence", () => {
    const noId = {
      ...CONFIG,
      sidekick: { enabled: true, recommendedModel: null },
    } as unknown as ConfigContextType;
    const { result: a } = renderHook(() => useSidekick(), {
      wrapper: ({ children }) => <Wrapper config={noId}>{children}</Wrapper>,
    });
    expect(a.current.available).toBe(false);
    expect(a.current.agentId).toBeNull();

    const absent = { backend: "x" } as unknown as ConfigContextType;
    const { result: b } = renderHook(() => useSidekick(), {
      wrapper: ({ children }) => <Wrapper config={absent}>{children}</Wrapper>,
    });
    expect(b.current.available).toBe(false);
  });

  test("getContext() is the route and the UI language when nothing is registered", () => {
    const { result } = renderHook(() => useSidekick(), { wrapper: Wrapper });
    // The language is there from the start, so the first message carries it.
    expect(result.current.getContext()).toEqual({
      route: "/agents/agent-7",
      language: "en",
    });
  });

  test("getContext() keeps the route and the label within the backend's caps", () => {
    // Over the caps the backend drops the whole context, not just the field.
    nav.pathname = `/agents/${"r".repeat(600)}`;
    const label = "L".repeat(260);
    function Page() {
      useSidekickPage({ type: "agent", id: "agent-7", label });
      return null;
    }
    const { result } = renderHook(() => useSidekick(), {
      wrapper: ({ children }) => (
        <Wrapper>
          <Page />
          {children}
        </Wrapper>
      ),
    });
    const context = result.current.getContext();
    expect(context.route).toHaveLength(500);
    expect(context.entity).toEqual({ type: "agent", id: "agent-7", label: "L".repeat(200) });
    // The registered entity itself is untouched.
    expect(result.current.entity?.label).toBe(label);
  });

  test("useSidekickPage sets the entity and clears it on unmount", () => {
    const entity: SidekickEntity = { type: "agent", id: "agent-7", label: "Support" };
    function Page() {
      useSidekickPage(entity);
      return null;
    }
    function Harness({ show }: { show: boolean }) {
      const sidekick = useSidekick();
      return (
        <>
          {show ? <Page /> : null}
          <output data-testid="entity">{JSON.stringify(sidekick.entity)}</output>
          <output data-testid="context">
            {JSON.stringify(sidekick.getContext())}
          </output>
        </>
      );
    }
    const view = render(
      <Wrapper>
        <Harness show={false} />
      </Wrapper>,
    );
    expect(screen.getByTestId("entity").textContent).toBe("null");

    view.rerender(
      <Wrapper>
        <Harness show />
      </Wrapper>,
    );
    expect(JSON.parse(screen.getByTestId("entity").textContent!)).toEqual(entity);
    expect(JSON.parse(screen.getByTestId("context").textContent!)).toEqual({
      route: "/agents/agent-7",
      entity,
      language: "en",
    });

    view.rerender(
      <Wrapper>
        <Harness show={false} />
      </Wrapper>,
    );
    expect(screen.getByTestId("entity").textContent).toBe("null");
  });

  test("useSidekickDirty adds while dirty and removes when clean or gone", () => {
    function Editor({ dirty }: { dirty: boolean }) {
      useSidekickDirty({ type: "agent", id: "agent-7" }, dirty);
      return null;
    }
    function Harness({ mounted, dirty }: { mounted: boolean; dirty: boolean }) {
      const sidekick = useSidekick();
      return (
        <>
          {mounted ? <Editor dirty={dirty} /> : null}
          <output data-testid="dirty">{JSON.stringify(sidekick.dirty)}</output>
          <output data-testid="context">
            {JSON.stringify(sidekick.getContext())}
          </output>
        </>
      );
    }
    const view = render(
      <Wrapper>
        <Harness mounted dirty={false} />
      </Wrapper>,
    );
    const dirty = () => JSON.parse(screen.getByTestId("dirty").textContent!);
    expect(dirty()).toEqual([]);

    view.rerender(
      <Wrapper>
        <Harness mounted dirty />
      </Wrapper>,
    );
    expect(dirty()).toEqual([{ type: "agent", id: "agent-7" }]);
    expect(JSON.parse(screen.getByTestId("context").textContent!)).toEqual({
      route: "/agents/agent-7",
      dirty: [{ type: "agent", id: "agent-7" }],
      language: "en",
    });

    view.rerender(
      <Wrapper>
        <Harness mounted dirty={false} />
      </Wrapper>,
    );
    expect(dirty()).toEqual([]);

    view.rerender(
      <Wrapper>
        <Harness mounted dirty />
      </Wrapper>,
    );
    expect(dirty()).toHaveLength(1);
    view.rerender(
      <Wrapper>
        <Harness mounted={false} dirty />
      </Wrapper>,
    );
    expect(dirty()).toEqual([]);
  });

  test("a language chosen with setLanguage replaces the UI locale in the context", () => {
    const { result } = renderHook(() => useSidekick(), { wrapper: Wrapper });
    expect(result.current.language).toBe("en");
    act(() => result.current.setLanguage("de"));
    expect(result.current.language).toBe("de");
    expect(result.current.getContext()).toEqual({
      route: "/agents/agent-7",
      language: "de",
    });
  });

  test("the language choice is remembered per user, and a blocked storage still lets it change", () => {
    const first = renderHook(() => useSidekick(), { wrapper: Wrapper });
    act(() => first.result.current.setLanguage("de"));
    first.unmount();
    expect(window.localStorage.getItem("exulu.sidekick.language.1")).toBe("de");

    const again = renderHook(() => useSidekick(), { wrapper: Wrapper });
    expect(again.result.current.language).toBe("de");
    again.unmount();

    const otherUser = { ...ADMIN, id: 2 };
    const other = renderHook(() => useSidekick(), {
      wrapper: ({ children }) => <Wrapper user={otherUser}>{children}</Wrapper>,
    });
    expect(other.result.current.language).toBe("en");
    other.unmount();

    vi.spyOn(window, "localStorage", "get").mockImplementation(() => {
      throw new Error("blocked");
    });
    const blocked = renderHook(() => useSidekick(), { wrapper: Wrapper });
    expect(blocked.result.current.language).toBe("en");
    act(() => blocked.result.current.setLanguage("fr"));
    expect(blocked.result.current.language).toBe("fr");
  });

  test("emitChanged reaches an onChanged subscriber until it unsubscribes", () => {
    const { result } = renderHook(() => useSidekick(), { wrapper: Wrapper });
    const listener = vi.fn();
    let off: () => void = () => {};
    act(() => {
      off = result.current.onChanged(listener);
    });
    act(() => result.current.emitChanged({ type: "agent", id: "agent-7" }));
    expect(listener).toHaveBeenCalledWith({ type: "agent", id: "agent-7" });

    off();
    act(() => result.current.emitChanged({ type: "agent", id: "agent-8" }));
    expect(listener).toHaveBeenCalledTimes(1);
  });

  test("open and sessionId are mirrored to localStorage and restored", () => {
    const first = renderHook(() => useSidekick(), { wrapper: Wrapper });
    act(() => {
      first.result.current.setOpen(true);
      first.result.current.setSessionId("session-1");
    });
    first.unmount();

    const second = renderHook(() => useSidekick(), { wrapper: Wrapper });
    expect(second.result.current.open).toBe(true);
    expect(second.result.current.sessionId).toBe("session-1");
  });

  test("the stored state belongs to one user, not the browser", () => {
    const first = renderHook(() => useSidekick(), { wrapper: Wrapper });
    act(() => {
      first.result.current.setOpen(true);
      first.result.current.setSessionId("session-of-user-1");
    });
    first.unmount();
    expect(window.localStorage.getItem("exulu.sidekick.session.1")).toBe(
      "session-of-user-1",
    );

    const otherUser = { ...ADMIN, id: 2 };
    const second = renderHook(() => useSidekick(), {
      wrapper: ({ children }) => <Wrapper user={otherUser}>{children}</Wrapper>,
    });
    expect(second.result.current.open).toBe(false);
    expect(second.result.current.sessionId).toBeNull();
  });

  test("a throwing localStorage does not break render", () => {
    vi.spyOn(window, "localStorage", "get").mockImplementation(() => {
      throw new Error("blocked");
    });
    const { result } = renderHook(() => useSidekick(), { wrapper: Wrapper });
    expect(result.current.open).toBe(false);
    act(() => {
      result.current.setOpen(true);
      result.current.setSessionId("session-2");
    });
    expect(result.current.open).toBe(true);
    expect(result.current.sessionId).toBe("session-2");
  });

  test("outside the provider the hooks are inert, not a crash", () => {
    const { result } = renderHook(() => {
      useSidekickPage({ type: "agent", id: "a" });
      useSidekickDirty({ type: "agent", id: "a" }, true);
      return useSidekick();
    });
    expect(result.current.available).toBe(false);
    expect(result.current.open).toBe(false);
    expect(result.current.getDirtyActions({ type: "agent", id: "a" })).toBeNull();
  });

  test("a dirty screen can register save and discard, and always the latest ones run", () => {
    const first = vi.fn();
    const latest = vi.fn();
    const discard = vi.fn();
    const { result, rerender } = renderHook(
      ({ save }: { save: () => void }) => {
        useSidekickDirty({ type: "agent", id: "a" }, true, { save, discard });
        return useSidekick();
      },
      { wrapper: Wrapper, initialProps: { save: first } },
    );
    rerender({ save: latest });
    const actions = result.current.getDirtyActions({ type: "agent", id: "a" });
    void actions?.save?.();
    actions?.discard?.();
    expect(first).not.toHaveBeenCalled();
    expect(latest).toHaveBeenCalledTimes(1);
    expect(discard).toHaveBeenCalledTimes(1);
  });

  test("a dirty entry without actions has none, and a clean screen has no entry", () => {
    const { result, rerender } = renderHook(
      ({ dirty }: { dirty: boolean }) => {
        useSidekickDirty({ type: "agent", id: "a" }, dirty);
        return useSidekick();
      },
      { wrapper: Wrapper, initialProps: { dirty: true } },
    );
    expect(result.current.getDirtyActions({ type: "agent", id: "a" })).toEqual({});
    rerender({ dirty: false });
    expect(result.current.getDirtyActions({ type: "agent", id: "a" })).toBeNull();
  });
});
