import { describe, expect, it } from "vitest";
import { isRoutineRunSession } from "./run-session";

describe("isRoutineRunSession", () => {
  it("recognises a run session from an object or its JSON string", () => {
    expect(isRoutineRunSession({ job_result_id: "jr-1" })).toBe(true);
    expect(isRoutineRunSession(JSON.stringify({ job_result_id: "jr-1" }))).toBe(true);
  });

  it("is false for ordinary sessions and unusable values", () => {
    expect(isRoutineRunSession({ job_result_id: null })).toBe(false);
    expect(isRoutineRunSession({ job_result_id: "" })).toBe(false);
    expect(isRoutineRunSession({})).toBe(false);
    expect(isRoutineRunSession(null)).toBe(false);
    expect(isRoutineRunSession(undefined)).toBe(false);
    expect(isRoutineRunSession("{not json")).toBe(false);
  });
});
