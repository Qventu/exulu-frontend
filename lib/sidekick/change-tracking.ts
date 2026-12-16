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

/** Tests only. */
export function resetChangeTracking(): void {
  live.clear();
  announced.clear();
}
