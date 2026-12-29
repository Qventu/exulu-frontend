/**
 * The Sidekick's read-only tools have no card of their own; the generic tool
 * header shows what they do instead of their raw name. Keys in the
 * `sidekick` message namespace.
 */
import { SIDEKICK_TOOL_NAMES } from "./tool-names";

const LABEL_KEYS: Record<string, string> = {
  [SIDEKICK_TOOL_NAMES.read]: "tools.read",
  [SIDEKICK_TOOL_NAMES.playbook]: "tools.playbook",
  [SIDEKICK_TOOL_NAMES.settingsRead]: "tools.settingsRead",
  [SIDEKICK_TOOL_NAMES.integrationRequests]: "tools.integrationRequests",
  [SIDEKICK_TOOL_NAMES.integrationTest]: "tools.integrationTest",
  // The connector tools without a card of their own: their finished calls use the generic header.
  [SIDEKICK_TOOL_NAMES.connectorApp]: "tools.connectorApp",
  [SIDEKICK_TOOL_NAMES.connectorTools]: "tools.connectorTools",
  [SIDEKICK_TOOL_NAMES.connectorTest]: "tools.connectorTest",
};

/** The message key for a raw tool name ("sidekick_read"), or null. */
export const sidekickToolLabelKey = (rawToolName: string): string | null =>
  Object.hasOwn(LABEL_KEYS, rawToolName) ? LABEL_KEYS[rawToolName] : null;

/**
 * What the working edge's status line says while a tool runs (keys in the
 * `sidekick` namespace). The read-only tools reuse their header labels; the
 * two change tools have a card of their own, so their labels are only used
 * here. The eval and routine tools' labels are also their card's working line.
 */
const WORKING_LABEL_KEYS: Record<string, string> = {
  ...LABEL_KEYS,
  [SIDEKICK_TOOL_NAMES.artifactScreenshot]: "tools.artifactScreenshot",
  // Its header says what it read; while it runs the line says it is reading.
  [SIDEKICK_TOOL_NAMES.settingsRead]: "tools.settingsReadWorking",
  [SIDEKICK_TOOL_NAMES.settingsSet]: "tools.settingsSet",
  [SIDEKICK_TOOL_NAMES.integrationDecide]: "tools.integrationDecide",
  [SIDEKICK_TOOL_NAMES.agentCreate]: "tools.agentCreate",
  [SIDEKICK_TOOL_NAMES.agentUpdate]: "tools.agentUpdate",
  [SIDEKICK_TOOL_NAMES.evalSetSave]: "tools.evalSetSave",
  [SIDEKICK_TOOL_NAMES.evalRun]: "tools.evalRun",
  [SIDEKICK_TOOL_NAMES.routineSave]: "tools.routineSave",
  [SIDEKICK_TOOL_NAMES.routineSchedule]: "tools.routineSchedule",
  [SIDEKICK_TOOL_NAMES.routineRun]: "tools.routineRun",
  [SIDEKICK_TOOL_NAMES.routineEmailTrigger]: "tools.routineEmailTrigger",
  [SIDEKICK_TOOL_NAMES.requestSecret]: "tools.requestSecret",
  // The three connector tools with a card (connector-approval.tsx): only their working line.
  [SIDEKICK_TOOL_NAMES.connectorPropose]: "tools.connectorPropose",
  [SIDEKICK_TOOL_NAMES.connectorReview]: "tools.connectorReview",
  [SIDEKICK_TOOL_NAMES.connectorRemove]: "tools.connectorRemove",
};

/** The message key for a running tool ("sidekick_agent_update"), or null. */
export const sidekickWorkingLabelKey = (rawToolName: string): string | null =>
  Object.hasOwn(WORKING_LABEL_KEYS, rawToolName) ? WORKING_LABEL_KEYS[rawToolName] : null;
