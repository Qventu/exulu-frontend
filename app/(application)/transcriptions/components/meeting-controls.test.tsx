// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, expect, it, vi } from "vitest";
import messages from "@/messages/en.json";
import type { Job } from "../types";
import { MeetingControls } from "./meeting-controls";

const send = vi.hoisted(() => vi.fn());
vi.mock("@apollo/client", () => ({ useMutation: () => [send, { loading: false }] }));
vi.mock("../queries", () => ({ MEETING_BOT_CONTROL: {} }));
vi.mock("../hooks", () => ({ useTicker: () => Date.now() }));
vi.mock("./meeting-composer", () => ({
  MeetingComposer: ({ booking }: { booking: Job }) => (
    <input aria-label="URL" defaultValue={booking.meeting_url ?? ""} />
  ),
}));
vi.mock("@/app/(application)/authenticated", async () => ({
  UserContext: (await import("react")).createContext({ user: { id: 5 } }),
}));

const t = messages.transcriptions.meeting;
const show = (job: Partial<Job>) => (
  <NextIntlClientProvider locale="en" messages={messages} timeZone="UTC">
    <MeetingControls
      job={{ id: "job", created_by: 5, recall_bot_id: "bot", status: "queued", ...job } as Job}
      onChanged={() => {}}
    />
  </NextIntlClientProvider>
);
afterEach(() => {
  cleanup();
  send.mockReset();
});
it("offers no bot control to someone who can only read the meeting", () => {
  render(show({ created_by: 8, bot_status: "in_call_recording" }));
  expect(screen.queryAllByRole("button")).toHaveLength(0);
});
it("freezes the selected booking during edits", () => {
  const join_at = new Date(Date.now() + 3600000).toISOString();
  const view = render(show({ join_at, meeting_url: "https://example.test/one" }));
  fireEvent.click(screen.getByRole("button", { name: t.edit }));
  view.rerender(show({ join_at, meeting_url: "https://example.test/two" }));
  expect((screen.getByLabelText("URL") as HTMLInputElement).value).toBe("https://example.test/one");
  expect(send).not.toHaveBeenCalled();
});
it("requires confirmation and keeps an uncertain exit visible until the provider confirms", async () => {
  const live = { bot_status: "in_call_recording" };
  const view = render(show(live));
  send.mockRejectedValueOnce(Error("timeout"));
  fireEvent.click(screen.getByRole("button", { name: t.stop }));
  expect(send).not.toHaveBeenCalled();
  fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: t.leave }));
  expect(await screen.findByText(t.unconfirmed)).toBeTruthy();
  expect(send).toHaveBeenCalledWith({ variables: { id: "job", action: "LEAVE" } });
  view.rerender(show({ bot_status: "leave_requested" }));
  expect(screen.getByText(t.pending)).toBeTruthy();
  expect(screen.getByRole("button", { name: t.check })).toBeTruthy();
  expect(screen.queryByText(t.ended)).toBeNull();
  view.rerender(show({ bot_status: "call_ended" }));
  expect(screen.getByText(t.ended)).toBeTruthy();
  expect(screen.queryAllByRole("button")).toHaveLength(0);
});
