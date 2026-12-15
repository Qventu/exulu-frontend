// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import * as React from "react";
import { afterEach, describe, expect, test, vi } from "vitest";

import enMessages from "@/messages/en.json";
import type { Agent } from "@/types/models/agent";

const grid = vi.hoisted(() => ({
  agents: [] as Agent[],
  error: undefined as Error | undefined,
}));

vi.mock("@apollo/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@apollo/client")>();
  return {
    ...actual,
    useQuery: () => ({
      data: grid.error ? undefined : { agentsPagination: { items: grid.agents } },
      error: grid.error,
      loading: false,
    }),
  };
});

import { AgentSlotsField, type AgentSlotsFieldProps } from "./agent-slots-field";

// vitest.config.ts does not set test.globals, so testing-library's implicit
// afterEach(cleanup) never registers — unmount explicitly.
afterEach(() => {
  cleanup();
  grid.error = undefined;
});

const agent = (id: string, name: string): Agent => ({
  id,
  name,
  type: "agent",
  active: true,
});

function renderField(props: Partial<AgentSlotsFieldProps> & { onChange: AgentSlotsFieldProps["onChange"] }) {
  return render(
    <NextIntlClientProvider locale="en" messages={enMessages}>
      <AgentSlotsField value={[]} isApp={true} {...props} />
    </NextIntlClientProvider>,
  );
}

describe("AgentSlotsField", () => {
  test("renders nothing for a non-app artifact", () => {
    const { container } = render(<AgentSlotsField value={[]} onChange={() => {}} isApp={false} />);
    expect(container.textContent).toBe("");
  });

  test("links in one click and never reuses or changes an existing key", () => {
    grid.agents = [agent("a1", "Agent One"), agent("a2", "Agent One")];
    const onChange = vi.fn();
    const existing = { key: "agent-one", agentId: "a1" };
    renderField({ value: [existing], onChange });

    fireEvent.click(screen.getByRole("button", { name: /Agent One Link/ }));
    expect(onChange).toHaveBeenCalledWith([existing, { key: "agent-one-2", agentId: "a2" }]);
  });

  test("supports a custom button key and refuses duplicate keys", async () => {
    grid.agents = [agent("a1", "Agent One")];
    const onChange = vi.fn();
    const existing = { key: "analyse", agentId: "a1" };
    renderField({ value: [existing], onChange });
    const summary = screen.getByText(enMessages.artifacts.agentLinkAdvanced);
    fireEvent.click(summary);
    fireEvent(summary.parentElement!, new Event("toggle"));
    const input = screen.getByRole("textbox");
    fireEvent.change(input, { target: { value: "analyse" } });
    const add = await screen.findByRole("button", { name: /Agent One Link/ }) as HTMLButtonElement;
    expect(add.disabled).toBe(true);
    expect(screen.getByText(enMessages.artifacts.agentSlotDuplicateKey)).toBeDefined();
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.change(input, { target: { value: " review " } });
    fireEvent.click(add);
    expect(onChange).toHaveBeenCalledWith([existing, { key: "review", agentId: "a1" }]);
  });

  test("a failed agents query is reported, not swallowed into an empty picker", () => {
    grid.agents = [];
    grid.error = new Error("Failed to fetch");
    renderField({ value: [], onChange: vi.fn() });

    expect(screen.getByRole("alert").textContent).toBe(
      enMessages.artifacts.agentSlotsLoadFailed,
    );
  });

  test("an empty picker is not a failed query", () => {
    grid.agents = [];
    renderField({ value: [], onChange: vi.fn() });

    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByText(enMessages.artifacts.agentSlotsLoadFailed)).toBeNull();
  });

  test("removing a slot reports the remaining list", () => {
    grid.agents = [agent("a1", "Agent One"), agent("a2", "Agent Two")];
    const onChange = vi.fn();
    renderField({
      value: [
        { key: "a", agentId: "a1" },
        { key: "b", agentId: "a2" },
      ],
      onChange,
    });

    const row = screen.getByText("Agent One").closest("li") as HTMLElement;
    fireEvent.click(within(row).getByRole("button"));

    expect(onChange).toHaveBeenCalledWith([{ key: "b", agentId: "a2" }]);
  });
});
