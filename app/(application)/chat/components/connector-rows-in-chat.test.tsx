// @vitest-environment jsdom
/**
 * A connector row on an agent is not a tool the chat can switch off: the backend reads it back with an empty
 * name, and never honours `disabledTools` for connector tools. So the chat's tool sheet, the "+" menu and the
 * slash menu leave connector rows out (a switch there would claim something that does not happen).
 * The rows below are shaped exactly as the backend returns them.
 */
import { act, cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import * as React from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import enMessages from "@/messages/en.json";

vi.mock("@/lib/api/session-files", () => ({ sessionFilesApi: { list: vi.fn().mockResolvedValue({ files: [] }) } }));
vi.mock("@apollo/client", async (orig) => ({
  ...(await orig<typeof import("@apollo/client")>()),
  useLazyQuery: () => [vi.fn().mockResolvedValue({}), { data: undefined }],
}));

import type { ChatSessionController } from "../hooks";
import { AttachMenu } from "./attach-menu";
import { CapabilitySheet } from "./capability-sheet";
import { useComposerAutocomplete } from "./composer-autocomplete/use-composer-autocomplete";

const CONNECTOR_ROW = {
  id: "9f8e7d6c-1111-4111-8111-111111111111",
  type: "connector",
  name: "",
  config: [{ name: "tools", value: "a,b" }],
};
const TOOL_ROW = { id: "bash", type: "function", name: "bash", config: [] };

beforeAll(() => {
  // Desktop: the sheet opens as a popover.
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia;
});
afterEach(cleanup);

const controllerWith = (tools: unknown[], over: Record<string, unknown> = {}) =>
  ({
    agent: { id: "a1", name: "A", tools, skills: [], sandbox_enabled: false },
    disabledTools: [],
    preApprovedTools: [],
    toggleTool: vi.fn(),
    enableAll: vi.fn(),
    disableAll: vi.fn(),
    revokePreApprovedTool: vi.fn(),
    maxInputLength: 10_000,
    session: { id: "s1" },
    status: "ready",
    compacting: false,
    projectFiles: null,
    ...over,
  }) as unknown as ChatSessionController;

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <NextIntlClientProvider locale="en" messages={enMessages}>
    {children}
  </NextIntlClientProvider>
);

describe("connector rows in the chat", () => {
  it("the tool sheet lists the agent's tools but no connector row", () => {
    const controller = controllerWith([TOOL_ROW, CONNECTOR_ROW]);
    render(<CapabilitySheet open onOpenChange={vi.fn()} controller={controller} />, { wrapper });
    const switches = screen.getAllByRole("switch");
    expect(switches).toHaveLength(1);
    expect(switches[0]!.getAttribute("aria-label")).toBe("Disable bash");
    fireEvent.click(screen.getByRole("button", { name: "Disable all" }));
    expect(controller.disableAll).toHaveBeenCalledWith(["bash"]);
  });

  it("the + menu offers no tools entry for an agent whose only row is a connector, and counts no connector as off", () => {
    const controller = controllerWith([CONNECTOR_ROW], { disabledTools: [CONNECTOR_ROW.id] });
    render(
      <AttachMenu controller={controller} onOpenPrompts={vi.fn()} onOpenContext={vi.fn()} onOpenCapabilities={vi.fn()} onCompactRequest={vi.fn()} />,
      { wrapper },
    );
    expect(screen.queryByText("1 off")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: enMessages.chat.attach.open }));
    expect(screen.queryByText(enMessages.chat.attach.skillsAndTools)).toBeNull();
  });

  it("the slash menu lists the agent's tools but no connector row", () => {
    const textarea = document.createElement("textarea");
    textarea.value = "/";
    textarea.setSelectionRange(1, 1);
    const { result } = renderHook(
      () =>
        useComposerAutocomplete({
          controller: controllerWith([TOOL_ROW, CONNECTOR_ROW]),
          input: "/",
          setInput: vi.fn(),
          inputRef: { current: textarea },
          onExecuteCommand: vi.fn(),
        }),
      { wrapper },
    );
    act(() => result.current.onSelect({} as never));
    const ids = result.current.items.map((i) => i.id);
    expect(ids.some((id) => id.includes(CONNECTOR_ROW.id))).toBe(false);
    expect(result.current.items.some((i) => i.kind === "tool" && i.name === "")).toBe(false);
    expect(result.current.items.some((i) => i.kind === "tool" && i.name === "bash")).toBe(true);
  });
});
