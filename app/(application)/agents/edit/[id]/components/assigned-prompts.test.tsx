// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import en from "@/messages/en.json";

import { ASSIGNED_PROMPTS_PAGE_SIZE, AssignedPrompts } from "./assigned-prompts";

// A fake server: 12 assigned prompts, paged and name-filtered like the backend.
const ALL = Array.from({ length: 12 }, (_, i) => ({
  id: `p-${i + 1}`,
  name: i === 7 ? "Quarterly report" : `Prompt ${i + 1}`,
}));
const calls: Array<{ page: number; limit: number; filters: any[] }> = [];

vi.mock("@/hooks/use-prompts", () => ({
  usePrompts: (variables: { page: number; limit: number; filters: any[] }) => {
    calls.push(variables);
    const needle = variables.filters.find((f) => f.name)?.name.contains as string | undefined;
    const matches = needle
      ? ALL.filter((p) => p.name.toLowerCase().includes(needle.toLowerCase()))
      : ALL;
    const start = (variables.page - 1) * variables.limit;
    const pageCount = Math.ceil(matches.length / variables.limit);
    return {
      loading: false,
      refetch: vi.fn(),
      previousData: undefined,
      data: {
        prompt_libraryPagination: {
          items: matches.slice(start, start + variables.limit),
          pageInfo: {
            pageCount,
            itemCount: matches.length,
            currentPage: variables.page,
            hasPreviousPage: variables.page > 1,
            hasNextPage: variables.page < pageCount,
          },
        },
      },
    };
  },
}));
vi.mock("./prompt-browser-sheet", () => ({ PromptBrowserSheet: () => null }));

const renderList = () =>
  render(
    <NextIntlClientProvider locale="en" messages={en}>
      <AssignedPrompts agentId="agent-1" agentName="Agent" user={{ id: 1 } as any}
        renderPrompt={(prompt) => <div data-testid="card">{prompt.name}</div>}
      />
    </NextIntlClientProvider>,
  );

const names = () => screen.getAllByTestId("card").map((el) => el.textContent);

describe("AssignedPrompts", () => {
  beforeEach(() => {
    calls.length = 0;
    vi.useFakeTimers();
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("renders one page, not the whole list, and asks the server for this agent's prompts", () => {
    renderList();
    expect(names()).toHaveLength(ASSIGNED_PROMPTS_PAGE_SIZE);
    expect(calls[0]).toMatchObject({
      page: 1,
      limit: ASSIGNED_PROMPTS_PAGE_SIZE,
      filters: [{ assigned_agents: { contains: "agent-1" } }],
    });
    expect(screen.getByText("12 prompt(s) assigned to this agent.")).toBeTruthy();
    expect(screen.getByText("Page 1 of 3")).toBeTruthy();
  });

  it("pages forward and back", () => {
    renderList();
    const prev = screen.getByRole("button", { name: "Go to previous page" });
    const next = screen.getByRole("button", { name: "Go to next page" });
    expect((prev as HTMLButtonElement).disabled).toBe(true);

    fireEvent.click(next);
    expect(names()[0]).toBe("Prompt 6");
    fireEvent.click(next);
    expect(names()).toEqual(["Prompt 11", "Prompt 12"]);
    expect((next as HTMLButtonElement).disabled).toBe(true);

    fireEvent.click(prev);
    expect(screen.getByText("Page 2 of 3")).toBeTruthy();
  });

  it("searches by name on the server, from page 1, and keeps the total in the header", () => {
    renderList();
    fireEvent.click(screen.getByRole("button", { name: "Go to next page" }));

    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "quarterly" } });
    act(() => void vi.advanceTimersByTime(300));

    expect(names()).toEqual(["Quarterly report"]);
    expect(calls.at(-1)).toMatchObject({
      page: 1,
      filters: [{ assigned_agents: { contains: "agent-1" } }, { name: { contains: "quarterly" } }],
    });
    expect(screen.getByText("12 prompt(s) assigned to this agent.")).toBeTruthy();
    // One page of results: no pager, but the search box stays to clear it.
    expect(screen.queryByText(/Page \d+ of/)).toBeNull();
    expect(screen.getByRole("searchbox")).toBeTruthy();
  });

  it("says so when nothing matches", () => {
    renderList();
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "zzz" } });
    act(() => void vi.advanceTimersByTime(300));
    expect(screen.getByText("No assigned prompts match “zzz”.")).toBeTruthy();
  });
});
