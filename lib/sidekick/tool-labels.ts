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

/**
 * What the working edge's status line says while a tool runs (keys in the
 * `sidekick` namespace). The read-only tools reuse their header labels; the
 * two change tools have a card of their own, so their labels are only used
 * here.
 */
const WORKING_LABEL_KEYS: Record<string, string> = {
  ...LABEL_KEYS,
  sidekick_agent_create: "tools.agentCreate",
  sidekick_agent_update: "tools.agentUpdate",
};

/** The message key for a running tool ("sidekick_agent_update"), or null. */
export const sidekickWorkingLabelKey = (rawToolName: string): string | null =>
  Object.hasOwn(WORKING_LABEL_KEYS, rawToolName) ? WORKING_LABEL_KEYS[rawToolName] : null;
