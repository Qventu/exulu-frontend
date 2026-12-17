/**
 * Pure helpers for the skill review card: make invisible characters visible,
 * compare skill file paths the way the backend does, and say which action
 * fingerprints the card displayed (the approval card needs the same list).
 */

// C0/C1 controls except tab and newline, soft hyphen, combining grapheme joiner, Arabic letter
// mark, Hangul fillers, the Mongolian vowel separator, zero-width and direction marks, line and
// paragraph separators, bidi embeddings/overrides and isolates, word joiner and friends,
// variation selectors, the BOM and the tag characters.
const HIDDEN =
  /[\u{0}-\u{8}\u{B}-\u{1F}\u{7F}-\u{9F}\u{AD}\u{34F}\u{61C}\u{115F}\u{180E}\u{200B}-\u{200F}\u{2028}-\u{202E}\u{2060}-\u{2069}\u{3164}\u{FE00}-\u{FE0F}\u{FEFF}\u{E0000}-\u{E007F}]/gu;

/** Text with every hidden character replaced by a badge like ‹U+202E›. A CRLF line ending is kept as a newline. */
export function revealHidden(text: string): string {
  return text.replace(/\r\n/g, "\n").replace(HIDDEN, (c) => `‹U+${(c.codePointAt(0) ?? 0).toString(16).toUpperCase().padStart(4, "0")}›`);
}

/** The shape of a skill id. */
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A skill file path without a leading "./" or "/". */
export const normalizeSkillPath = (path: string): string => path.trim().replace(/\\/g, "/").replace(/^(?:\.?\/)+/, "");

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
