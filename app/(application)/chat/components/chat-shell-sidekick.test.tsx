// @vitest-environment jsdom
/**
 * The Sidekick's agent never runs on the /chat page (chat-shell.tsx): a link
 * to /chat/<sidekick id>/<session> hands the session to the Sidekick panel,
 * opens it, and replaces the URL with /agents, rendering nothing of the chat
 * meanwhile. Any other agent renders exactly as before.
 */
import { cleanup, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import * as React from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

const nav = vi.hoisted(() => ({
  replace: vi.fn(),
  segment: "s-42" as string | null,
  pathname: "/chat/sk-agent/s-42",
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: nav.replace, refresh: vi.fn() }),
  usePathname: () => nav.pathname,
  useSelectedLayoutSegment: () => nav.segment,
}));

import { ConfigContext, type ConfigContextType } from "@/components/shell/config-context";
import { SidekickProvider, useSidekick } from "@/components/sidekick/sidekick-provider";
import enMessages from "@/messages/en.json";
import type { Agent } from "@/types/models/agent";

import { ChatShell } from "./chat-shell";

const CONFIG = {
  backend: "http://backend",
  sidekick: { enabled: true, recommendedModel: null, agentId: "sk-agent" },
} as unknown as ConfigContextType;
const ADMIN = { id: 1, super_admin: true, role: { name: "admin", agents: "write" } };
const VIEWER = { id: 2, super_admin: false, role: { name: "viewer", agents: "read" } };

const sidekick = { current: null as null | ReturnType<typeof useSidekick> };
function Probe() {
  const api = useSidekick();
  React.useEffect(() => {
    sidekick.current = api;
  });
  return null;
}

function show(agentId: string, user: typeof ADMIN = ADMIN) {
  return render(
    <NextIntlClientProvider locale="en" messages={enMessages}>
      <ConfigContext.Provider value={CONFIG}>
        <SidekickProvider user={user}>
          <Probe />
          <ChatShell agent={{ id: agentId, name: "Agent" } as Agent}>
            <div data-testid="chat">the chat</div>
          </ChatShell>
        </SidekickProvider>
      </ConfigContext.Provider>
    </NextIntlClientProvider>,
  );
}

beforeEach(() => {
  nav.replace.mockClear();
  nav.segment = "s-42";
  nav.pathname = "/chat/sk-agent/s-42";
  sidekick.current = null;
});

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

describe("ChatShell: the Sidekick's agent", () => {
  test("hands the session to the panel, opens it and redirects, rendering no chat", () => {
    show("sk-agent");
    expect(screen.queryByTestId("chat")).toBeNull();
    expect(nav.replace).toHaveBeenCalledWith("/agents");
    expect(sidekick.current!.open).toBe(true);
    expect(sidekick.current!.sessionId).toBe("s-42");
  });

  test("/new opens the panel on a fresh conversation", () => {
    window.localStorage.setItem("exulu.sidekick.session.1", "older-session");
    nav.segment = "new";
    nav.pathname = "/chat/sk-agent/new";
    show("sk-agent");
    expect(screen.queryByTestId("chat")).toBeNull();
    expect(nav.replace).toHaveBeenCalledWith("/agents");
    expect(sidekick.current!.open).toBe(true);
    expect(sidekick.current!.sessionId).toBeNull();
  });

  test("a user who may not use the Sidekick is only redirected", () => {
    show("sk-agent", VIEWER);
    expect(screen.queryByTestId("chat")).toBeNull();
    expect(nav.replace).toHaveBeenCalledWith("/agents");
    expect(sidekick.current!.open).toBe(false);
    expect(sidekick.current!.sessionId).toBeNull();
  });

  test("any other agent renders as before, without a redirect", () => {
    nav.pathname = "/chat/agent-1/s-42";
    show("agent-1");
    expect(screen.getByTestId("chat")).toBeTruthy();
    expect(nav.replace).not.toHaveBeenCalled();
    expect(sidekick.current!.open).toBe(false);
  });
});
