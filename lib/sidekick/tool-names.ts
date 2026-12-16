/**
 * The Sidekick's tool names, in one place (the backend's ee/sidekick tool
 * ids). The chat sees a tool as its raw name ("sidekick_agent_update") in
 * progress and labels, and as a part type ("tool-sidekick_agent_update") in
 * messages and pre-approval keys.
 */

export const SIDEKICK_TOOL_NAMES = {
  read: "sidekick_read",
  playbook: "sidekick_playbook",
  agentCreate: "sidekick_agent_create",
  agentUpdate: "sidekick_agent_update",
} as const;

/** The message part types of the two change tools. */
export const SIDEKICK_AGENT_CREATE_PART = `tool-${SIDEKICK_TOOL_NAMES.agentCreate}` as const;
export const SIDEKICK_AGENT_UPDATE_PART = `tool-${SIDEKICK_TOOL_NAMES.agentUpdate}` as const;
