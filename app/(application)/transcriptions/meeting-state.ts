import type { Job } from "./types";

export function localJoinTime(value?: string | null) {
  if (!value) return "";
  const d = new Date(value);
  return Number.isNaN(d.getTime())
    ? ""
    : new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

export function meetingState(job: Pick<Job, "status" | "bot_status" | "join_at">, now: number) {
  switch (job.bot_status) {
    case "call_ended":
    case "done":
      return "ended";
    case "in_call_recording":
      return "live";
    case "joining_call":
      return "joining";
    case "in_waiting_room":
      return "waiting";
    case "in_call_not_recording":
      return "idle";
    case "leave_requested":
      return "pending";
    default:
      return job.status === "queued" &&
        (!job.bot_status || job.bot_status === "ready") &&
        job.join_at &&
        new Date(job.join_at).getTime() > now
        ? "scheduled"
        : "unknown";
  }
}
