/**
 * The Sidekick's tool names, in one place (the backend's ee/sidekick tool
 * ids). The chat sees a tool as its raw name ("sidekick_agent_update") in
 * progress and labels, and as a part type ("tool-sidekick_agent_update") in
 * messages and pre-approval keys.
 */

export const SIDEKICK_TOOL_NAMES = {
  read: "sidekick_read",
  playbook: "sidekick_playbook",
  artifactScreenshot: "sidekick_artifact_screenshot",
  agentCreate: "sidekick_agent_create",
  agentUpdate: "sidekick_agent_update",
  evalSetSave: "sidekick_eval_set_save",
  evalRun: "sidekick_eval_run",
  routineSave: "sidekick_routine_save",
  routineSchedule: "sidekick_routine_schedule",
  routineRun: "sidekick_routine_run",
  routineEmailTrigger: "sidekick_routine_email_trigger",
  requestSecret: "sidekick_request_secret",
  settingsRead: "sidekick_settings_read",
  settingsSet: "sidekick_settings_set",
  integrationRequests: "sidekick_integration_requests",
  integrationDecide: "sidekick_integration_decide",
  integrationTest: "sidekick_integration_test",
  connectorPropose: "sidekick_connector_propose",
  connectorApp: "sidekick_connector_app",
  connectorTools: "sidekick_connector_tools",
  connectorReview: "sidekick_connector_review",
  connectorTest: "sidekick_connector_test",
  connectorRemove: "sidekick_connector_remove",
} as const;

/** The message part types of the two change tools. */
export const SIDEKICK_AGENT_CREATE_PART = `tool-${SIDEKICK_TOOL_NAMES.agentCreate}` as const;
export const SIDEKICK_AGENT_UPDATE_PART = `tool-${SIDEKICK_TOOL_NAMES.agentUpdate}` as const;

/** The message part types of the eval and routine tools (the op card's parts). */
export const SIDEKICK_OP_PARTS = {
  evalSetSave: `tool-${SIDEKICK_TOOL_NAMES.evalSetSave}`,
  evalRun: `tool-${SIDEKICK_TOOL_NAMES.evalRun}`,
  routineSave: `tool-${SIDEKICK_TOOL_NAMES.routineSave}`,
  routineSchedule: `tool-${SIDEKICK_TOOL_NAMES.routineSchedule}`,
  routineRun: `tool-${SIDEKICK_TOOL_NAMES.routineRun}`,
  routineEmailTrigger: `tool-${SIDEKICK_TOOL_NAMES.routineEmailTrigger}`,
  settingsSet: `tool-${SIDEKICK_TOOL_NAMES.settingsSet}`,
  integrationDecide: `tool-${SIDEKICK_TOOL_NAMES.integrationDecide}`,
} as const;

/** The message part type of the secure key card (sidekick-secret-card.tsx). */
export const SIDEKICK_SECRET_PART = `tool-${SIDEKICK_TOOL_NAMES.requestSecret}` as const;
