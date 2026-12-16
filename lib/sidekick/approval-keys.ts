/**
 * "Allow for this chat" for the Sidekick's agent update tool.
 *
 * The chat stores pre-approvals as raw part types in
 * `pre-approved-tool-calls-<sessionId>` (chat/hooks.ts). For the update tool
 * the card stores two keys: the part type (the platform's convention) and the
 * part type scoped to one agent, which is what the backend checks
 * (`tool-sidekick_agent_update:<agentId>`, ee/sidekick/agent-tools.ts). The
 * two belong together: revoking either removes all of them, and the
 * capability sheet shows the scoped keys under their tool's row.
 */

import { SIDEKICK_AGENT_UPDATE_PART } from "./tool-names";

export const SIDEKICK_UPDATE_TOOL = SIDEKICK_AGENT_UPDATE_PART;

const SCOPED_PREFIX = `${SIDEKICK_UPDATE_TOOL}:`;

const isSidekickUpdateKey = (key: string): boolean =>
  key === SIDEKICK_UPDATE_TOOL || key.startsWith(SCOPED_PREFIX);

/** The keys "Allow for this chat" stores for an update of `agentId`. */
export const sidekickUpdateApprovalKeys = (agentId: string): string[] => [
  SIDEKICK_UPDATE_TOOL,
  `${SCOPED_PREFIX}${agentId}`,
];

/** The pre-approval list after revoking `key`. */
export const withoutRevokedKeys = (list: string[], key: string): string[] =>
  isSidekickUpdateKey(key)
    ? list.filter((item) => !isSidekickUpdateKey(item))
    : list.filter((item) => item !== key);

/** A scoped key is not a row of its own while its tool's row is shown. */
export const hiddenApprovalRow = (key: string, list: string[]): boolean =>
  key.startsWith(SCOPED_PREFIX) && list.includes(SIDEKICK_UPDATE_TOOL);
