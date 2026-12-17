// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, expect, it, vi } from "vitest";
import type { DynamicToolUIPart } from "ai";
import type { Agent } from "@/types/models/agent";
import messages from "@/messages/en.json";
import { ToolCallApproval } from "./tool-call-approval";
import { ToolCallApprovalGroup } from "./tool-call-approval-group";
import { WebSearchNotice } from "./web-search-notice";
import { withApprovedTools } from "../approved-tools-body";

vi.mock("./create-project-card", () => ({ CreateProjectApprovalSummary: () => null }));
afterEach(() => {
  cleanup();
  localStorage.clear();
});
const type = "tool-Internet_Search";
const parts = Array.from(
  { length: 8 },
  (_, index) =>
    ({
      type,
      state: "approval-requested",
      approval: { id: String(index) },
      input: { query: "Query number " + index },
    }) as unknown as DynamicToolUIPart,
);
const wrap = (child: React.ReactNode) => (
  <NextIntlClientProvider locale="en" messages={messages}>
    {child}
  </NextIntlClientProvider>
);

it.each(["single", "grouped"])(
  "discloses each %s search and persists before automatic resume",
  (mode) => {
    const onApproveForChat = (key: string) =>
      localStorage.setItem("pre-approved-tool-calls-session", JSON.stringify([key]));
    const resume = vi.fn(async () => {
      expect(withApprovedTools(undefined, "session").approvedTools).toBe(JSON.stringify([type]));
      expect(withApprovedTools(undefined, "other")).toEqual({});
    });
    const props = { addToolApprovalResponse: resume, onApproveForChat };
    render(
      wrap(
        mode === "single" ? (
          <ToolCallApproval part={parts[0]!} {...props} />
        ) : (
          <ToolCallApprovalGroup parts={parts} toolType={type} {...props} />
        ),
      ),
    );
    expect(screen.getByText(messages.chat.approval.scope)).toBeTruthy();
    expect(screen.queryByText(/Perplexity/)).toBeNull();
    const count = mode === "single" ? 1 : parts.length;
    expect(screen.getAllByText(/Query number/)).toHaveLength(count);
    fireEvent.click(screen.getByRole("button", { name: messages.chat.approval.allowForChat }));
    expect(resume).toHaveBeenCalledTimes(count);
  },
);

it("keeps agent policy distinct from a revocable browser grant", () => {
  const revoke = vi.fn();
  const agent = {
    tools: [
      {
        id: "internet_search",
        config: [{ type: "boolean", name: "automatic_web_search", variable: "true" }],
      },
    ],
  } as Agent;
  const { rerender } = render(
    wrap(<WebSearchNotice agent={agent} grants={[type]} revoke={revoke} />),
  );
  fireEvent.click(screen.getByRole("button", { name: messages.chat.approval.revoke }));
  expect(revoke).toHaveBeenCalledWith(type);
  rerender(wrap(<WebSearchNotice agent={agent} grants={[]} revoke={revoke} />));
  expect(screen.queryByRole("button")).toBeNull();
  expect(screen.getByText(messages.chat.approval.auto)).toBeTruthy();
});
