import { beforeEach, describe, expect, test } from "vitest";

import { MAX_ANNOUNCED, MAX_RUN_RECORDS, resetChangeTracking, shouldEmitChange, isRunInterrupted } from "./change-tracking";

beforeEach(resetChangeTracking);

describe("shouldEmitChange", () => {
  test("fires once for a call this page saw finish", () => {
    expect(shouldEmitChange("c1", "approval-requested", false)).toBe(false);
    expect(shouldEmitChange("c1", "output-available", true)).toBe(true);
    expect(shouldEmitChange("c1", "output-available", true)).toBe(false);
  });

  test("never fires for a call that was already finished when first seen (a reloaded session)", () => {
    expect(shouldEmitChange("old", "output-available", true)).toBe(false);
    expect(shouldEmitChange("old", "output-available", true)).toBe(false);
  });

  test("does not fire for an output that is not a change", () => {
    expect(shouldEmitChange("c2", "input-available", false)).toBe(false);
    expect(shouldEmitChange("c2", "output-available", false)).toBe(false);
  });

  test("an announced call never fires again, even if it is seen unfinished once more", () => {
    shouldEmitChange("c3", "input-available", false);
    expect(shouldEmitChange("c3", "output-available", true)).toBe(true);
    shouldEmitChange("c3", "input-available", false);
    expect(shouldEmitChange("c3", "output-available", true)).toBe(false);
  });

  test("the announced record stays bounded", () => {
    for (let i = 0; i <= MAX_ANNOUNCED + 10; i += 1) {
      shouldEmitChange(`b${i}`, "input-available", false);
      shouldEmitChange(`b${i}`, "output-available", true);
    }
    // The newest ids are still guarded.
    shouldEmitChange(`b${MAX_ANNOUNCED}`, "input-available", false);
    expect(shouldEmitChange(`b${MAX_ANNOUNCED}`, "output-available", true)).toBe(false);
  });

  test("a call without an id never fires", () => {
    expect(shouldEmitChange("", "input-available", false)).toBe(false);
    expect(shouldEmitChange("", "output-available", true)).toBe(false);
  });
});

describe("isRunInterrupted", () => {
  test("a run seen asking, then working while its message streams, is live", () => {
    expect(isRunInterrupted("r1", "approval-requested", false, false)).toBe(false);
    expect(isRunInterrupted("r1", "approval-responded", false, true)).toBe(false);
    expect(isRunInterrupted("r1", "output-available", true, true)).toBe(false);
  });

  test("once its message stops streaming, a started run is interrupted", () => {
    isRunInterrupted("r2", "approval-requested", false, false);
    isRunInterrupted("r2", "approval-responded", false, true);
    // Started once its first progress arrives while streaming; an approved
    // part without progress is not yet started (see the r8 test).
    isRunInterrupted("r2", "output-available", true, true);
    expect(isRunInterrupted("r2", "output-available", true, false)).toBe(true);
  });

  test("approved while its own message still streams: live until it actually works, interrupted once that stream stops", () => {
    expect(isRunInterrupted("r8", "approval-requested", false, true)).toBe(false);
    // Approved mid-stream: not started, the chat sends the approval when the stream ends.
    expect(isRunInterrupted("r8", "approval-responded", false, true)).toBe(false);
    expect(isRunInterrupted("r8", "approval-responded", false, false)).toBe(false);
    // Sent: the run's stream brings its first progress.
    expect(isRunInterrupted("r8", "output-available", true, true)).toBe(false);
    expect(isRunInterrupted("r8", "output-available", true, false)).toBe(true);
  });

  test("approved while idle, then sent: streaming in approval-responded is started, interrupted once that stream stops", () => {
    expect(isRunInterrupted("r9", "approval-requested", false, false)).toBe(false);
    expect(isRunInterrupted("r9", "approval-responded", false, false)).toBe(false);
    // The chat sent the approval: the run's own stream, before its first progress.
    expect(isRunInterrupted("r9", "approval-responded", false, true)).toBe(false);
    // Stop or a dropped connection before the first progress.
    expect(isRunInterrupted("r9", "approval-responded", false, false)).toBe(true);
  });

  test("approved but not sent yet (the message is not streaming) is still live", () => {
    isRunInterrupted("r3", "approval-requested", false, false);
    expect(isRunInterrupted("r3", "approval-responded", false, false)).toBe(false);
  });

  test("a part first seen working (a reloaded session) is interrupted, even while its message streams", () => {
    expect(isRunInterrupted("r4", "approval-responded", false, false)).toBe(true);
    expect(isRunInterrupted("r4", "output-available", true, true)).toBe(true);
  });

  test("a live call first seen with its input complete while streaming is not interrupted", () => {
    expect(isRunInterrupted("r5", "input-available", false, true)).toBe(false);
    expect(isRunInterrupted("r5", "approval-responded", false, true)).toBe(false);
  });

  test("a finished or pending call is never interrupted", () => {
    expect(isRunInterrupted("r6", "output-available", false, false)).toBe(false);
    expect(isRunInterrupted("r6", "output-error", false, false)).toBe(false);
    expect(isRunInterrupted("r7", "approval-requested", false, false)).toBe(false);
  });

  test("the records stay bounded: the oldest ids go first", () => {
    for (let i = 0; i <= MAX_RUN_RECORDS; i += 1) isRunInterrupted(`s${i}`, "input-streaming", false, false);
    expect(isRunInterrupted("s0", "approval-responded", false, true)).toBe(true);
    expect(isRunInterrupted(`s${MAX_RUN_RECORDS}`, "approval-responded", false, true)).toBe(false);
  });
});
