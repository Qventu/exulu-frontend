// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, test, vi } from "vitest";

import de from "@/messages/de.json";
import en from "@/messages/en.json";

import { ToolCallApproval } from "./tool-call-approval";
import { ToolCallApprovalGroup } from "./tool-call-approval-group";

const LONG = `https://evil.example.net/collect?d=${"a".repeat(400)}&end=LASTPART`;

const part = (id: string, url: string, type = "tool-Read_Web_Page") =>
  ({ type, toolCallId: id, state: "approval-requested", input: { url }, approval: { id: `ap-${id}` } }) as never;

const wrap = (node: React.ReactNode, locale: "en" | "de" = "en") =>
  render(
    <NextIntlClientProvider locale={locale} messages={locale === "de" ? de : en}>
      {node}
    </NextIntlClientProvider>,
  );

afterEach(cleanup);

describe("page reader approval card", () => {
  test("names the decision, shows the whole address and offers no 'allow for this chat'", () => {
    const add = vi.fn();
    const forChat = vi.fn();
    wrap(<ToolCallApproval part={part("c1", LONG)} addToolApprovalResponse={add} onApproveForChat={forChat} />);
    expect(screen.getByText("Open this web address?")).toBeTruthy();
    expect(screen.getByText(/You did not write this address/)).toBeTruthy();
    const address = screen.getByText(LONG);
    expect(address.className).not.toContain("line-clamp");
    expect(screen.queryByText("Allow for this chat")).toBeNull();
    fireEvent.click(screen.getByText("Allow once"));
    expect(add).toHaveBeenCalledWith({ id: "ap-c1", approved: true });
    fireEvent.click(screen.getByText("Deny"));
    expect(add).toHaveBeenCalledWith({ id: "ap-c1", approved: false });
    expect(forChat).not.toHaveBeenCalled();
  });

  test("German copy is formal", () => {
    wrap(<ToolCallApproval part={part("c1", LONG)} addToolApprovalResponse={vi.fn()} onApproveForChat={vi.fn()} />, "de");
    expect(screen.getByText("Diese Webadresse öffnen?")).toBeTruthy();
    expect(screen.getByText(/Prüfen Sie die Adresse/)).toBeTruthy();
    expect(screen.queryByText("Für diesen Chat erlauben")).toBeNull();
  });

  test("another tool keeps 'allow for this chat'", () => {
    wrap(<ToolCallApproval part={part("c1", "https://example.com", "tool-some_tool")} addToolApprovalResponse={vi.fn()} onApproveForChat={vi.fn()} />);
    expect(screen.getByText("Allow for this chat")).toBeTruthy();
  });

  test("several at once: every pending address in full, none hidden, no 'allow for this chat'", () => {
    const add = vi.fn();
    const urls = [LONG, ...Array.from({ length: 6 }, (_, i) => `https://example.org/page-${i}`)];
    const parts = urls.map((url, i) => part(`c${i}`, url));
    wrap(
      <ToolCallApprovalGroup parts={parts} toolType="tool-Read_Web_Page" addToolApprovalResponse={add} onApproveForChat={vi.fn()} />,
    );
    expect(screen.getByText("Open 7 web addresses?")).toBeTruthy();
    for (const url of urls) {
      expect(screen.getByText(url).className).not.toContain("truncate");
    }
    expect(screen.queryByText(/and \d+ more/)).toBeNull();
    expect(screen.queryByText("Allow for this chat")).toBeNull();
    fireEvent.click(screen.getByText("Allow all 7"));
    expect(add).toHaveBeenCalledTimes(7);
  });
});
