/**
 * The Sidekick's read-only tools have no card of their own; the generic tool
 * header shows what they do instead of their raw name. Keys in the
 * `sidekick` message namespace.
 */
const LABEL_KEYS: Record<string, string> = {
  sidekick_read: "tools.read",
  sidekick_playbook: "tools.playbook",
};

/** The message key for a raw tool name ("sidekick_read"), or null. */
export const sidekickToolLabelKey = (rawToolName: string): string | null =>
  Object.hasOwn(LABEL_KEYS, rawToolName) ? LABEL_KEYS[rawToolName] : null;
