/**
 * When a Sidekick change card may announce its change (`emitChanged`).
 *
 * A message part re-renders many times while it streams, its card can
 * remount (the panel reloads a conversation, a list re-keys), and a session
 * opened from history arrives with every change already finished. So the
 * rule is per tool call id and lives outside React, for the page session:
 *
 * - a call this client saw in any unfinished state is "live";
 * - a live call announces once, when it finishes as a change;
 * - a call first seen finished (loaded from history) never announces, so
 *   reopening an old conversation does not reload the pages it changed.
 */

const live = new Set<string>();
// Insertion-ordered, so the oldest ids go first once the record is full. Far
// more calls than one page session shows; an id that old has long left the
// screen and will not render as a change again.
const announced = new Set<string>();
export const MAX_ANNOUNCED = 1000;

/**
 * Record the call's state; true exactly once, when a live call has finished
 * with a change.
 */
export function shouldEmitChange(
  toolCallId: string,
  state: string | undefined,
  isChange: boolean,
): boolean {
  if (!toolCallId) return false;
  if (state !== "output-available") {
    live.add(toolCallId);
    return false;
  }
  // Finished: the call is no longer live, whatever it returned.
  const wasLive = live.delete(toolCallId);
  if (!isChange || !wasLive || announced.has(toolCallId)) {
    return false;
  }
  announced.add(toolCallId);
  if (announced.size > MAX_ANNOUNCED) {
    const oldest = announced.values().next().value;
    if (oldest !== undefined) announced.delete(oldest);
  }
  return true;
}

// Run calls seen before they started working, run calls seen approved while
// their message was idle, and run calls seen streaming once started;
// insertion-ordered and bounded like `announced`.
const seenBeforeRun = new Set<string>();
const seenApprovedIdle = new Set<string>();
const seenStarted = new Set<string>();
export const MAX_RUN_RECORDS = 1000;

const addBounded = (set: Set<string>, id: string) => {
  if (set.has(id)) return;
  set.add(id);
  if (set.size > MAX_RUN_RECORDS) {
    const oldest = set.values().next().value;
    if (oldest !== undefined) set.delete(oldest);
  }
};

/**
 * Whether a run tool's part (test run, routine run) is interrupted: still
 * unfinished, but nothing will finish it on this page. Records what it sees,
 * so call it on every render (idempotent).
 *
 * - Seen before it ran: while its input streamed, while it asked for
 *   approval, or with its input complete while its message streamed (the
 *   step before the approval request). A part never seen so is stale (a
 *   reloaded session): interrupted, even if its message streams again.
 * - Started: it carries progress (which only a stream delivers), or it was
 *   seen streaming in a state past approval, or seen "approval-responded"
 *   while streaming after it was seen approved with its message idle (the
 *   chat sends the approval only from idle, so a stream after that is the
 *   run's own). A started run whose message no longer streams (Stop, a
 *   dropped connection, a newer turn) is interrupted.
 * - Approved but not started: still live. "approval-responded" while its
 *   message streams does not by itself count as started: the user may
 *   approve while the message that asked is still streaming, and the chat
 *   sends the approval only once that stream ends (or after a tick, or after
 *   the message's other approvals).
 */
export function isRunInterrupted(
  toolCallId: string,
  state: string | undefined,
  preliminary: boolean,
  streaming: boolean,
): boolean {
  if (!toolCallId) return false;
  if (state === "input-streaming" || state === "approval-requested" || (state === "input-available" && streaming)) {
    addBounded(seenBeforeRun, toolCallId);
    return false;
  }
  const unfinished = preliminary || state === "input-available" || state === "approval-responded";
  if (!unfinished) return false;
  if (state === "approval-responded" && !streaming) addBounded(seenApprovedIdle, toolCallId);
  if (streaming && (state !== "approval-responded" || seenApprovedIdle.has(toolCallId))) {
    addBounded(seenStarted, toolCallId);
  }
  if (!seenBeforeRun.has(toolCallId)) return true;
  return !streaming && (preliminary || seenStarted.has(toolCallId));
}

/** Tests only. */
export function resetChangeTracking(): void {
  live.clear();
  announced.clear();
  seenBeforeRun.clear();
  seenApprovedIdle.clear();
  seenStarted.clear();
}
