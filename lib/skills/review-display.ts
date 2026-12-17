/**
 * Pure helpers for the skill review card: make invisible characters visible,
 * compare skill file paths the way the backend does, and say which action
 * fingerprints the card displayed (the approval card needs the same list).
 */

// C0/C1 controls except tab and newline, zero-width and direction marks, bidi
// embeddings/overrides and isolates, word joiner and friends, the BOM.
const HIDDEN = /[\u0000-\u0008\u000B-\u001F\u007F-\u009F​-‏‪-‮⁠-⁩﻿]/g;

/** Text with every hidden character replaced by a badge like ‹U+202E›. A CRLF line ending is kept as a newline. */
export function revealHidden(text: string): string {
  return text.replace(/\r\n/g, "\n").replace(HIDDEN, (c) => `‹U+${c.charCodeAt(0).toString(16).toUpperCase().padStart(4, "0")}›`);
}

/** A skill file path without a leading "./" or "/". */
export const normalizeSkillPath = (path: string): string => path.trim().replace(/^(?:\.?\/)+/, "");

/** The normalised paths that occur more than once. */
export function duplicatePaths(paths: string[]): string[] {
  const seen = new Set<string>();
  const dupes = new Set<string>();
  for (const p of paths.map(normalizeSkillPath)) (seen.has(p) ? dupes : seen).add(p);
  return [...dupes];
}

/** The fingerprints of the actions a review displays (actions an older server sent without one are left out). */
export function displayedFingerprints(review: { actions: Array<{ action: string; fingerprint?: string }> }): Array<{ action: string; fingerprint: string }> {
  return review.actions.flatMap((a) => (a.fingerprint ? [{ action: a.action, fingerprint: a.fingerprint }] : []));
}
