import { it, expect } from "vitest";
import { meetingState, localJoinTime } from "./meeting-state";

it("keeps local time for the edit form and separates scheduled from live", () => {
  const join_at = "2027-01-02T10:00:00Z";
  const job = { status: "queued" as const, join_at };
  expect(new Date(localJoinTime(join_at)).getTime()).toBe(Date.parse(join_at));
  expect(meetingState(job, 0)).toBe("scheduled");
  expect(meetingState(job, Date.parse(join_at))).toBe("unknown");
  expect(meetingState({ ...job, bot_status: "in_call_recording" }, 0)).toBe("live");
});
it("only confirms exit on provider departure events", () => {
  const job = { status: "transcribing" as const };
  expect(meetingState(job, 0)).toBe("unknown");
  expect(meetingState({ ...job, bot_status: "leave_requested" }, 0)).toBe("pending");
  for (const bot_status of ["done", "call_ended"])
    expect(meetingState({ ...job, bot_status }, 0)).toBe("ended");
});
