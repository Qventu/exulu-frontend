/**
 * The Sidekick's contract with the backend (ee/sidekick in the backend).
 * Mirrors the backend shapes exactly; later frontend tasks import from here.
 */

export type SidekickEntityType =
  | "agent"
  | "skill"
  | "context"
  | "routine"
  | "eval_set";

/** Sent as `sidekickContext` in the body of every Sidekick message. */
export type SidekickContext = {
  /** The pathname, at most 500 characters. */
  route: string;
  entity?: { type: SidekickEntityType; id: string; label?: string };
  /** Things with unsaved edits on screen. */
  dirty?: Array<{ type: SidekickEntityType; id: string }>;
  /** e.g. "de", "en". */
  language?: string;
};

/** What a screen declares it shows (`useSidekickPage`). */
export type SidekickEntity = NonNullable<SidekickContext["entity"]>;

/** The output of the Sidekick's change tools. */
export type SidekickChangeOutput =
  | {
      type: "sidekick_changed";
      action: "created" | "updated";
      resource: { type: "agent"; id: string; label: string };
      changed: string[];
      result: string;
    }
  | { type: "sidekick_no_access"; result: string }
  | {
      type: "sidekick_blocked_unsaved";
      resource: { type: string; id: string };
      result: string;
    }
  | { type: "sidekick_error"; result: string };

/** A resource named by the result of an eval or routine tool. */
export type SidekickResource =
  | { type: "agent"; id: string; label: string }
  | { type: "eval_set"; id: string; label: string }
  | { type: "eval_run"; id: string; label: string; evalSetId: string }
  | { type: "routine"; id: string; label: string }
  /** The Sidekick's own settings: no page to jump to. */
  | { type: "sidekick_settings"; id: string; label: string }
  /** A skill whose request actions were reviewed. */
  | { type: "skill"; id: string; label: string };

export type SidekickCaseState = "waiting" | "running" | "passed" | "failed" | "error";

/** What the backend's skillRequestReview returns, as the approval tool's result carries it. */
export type SidekickRequestReview = {
  actions: Array<{
    action: string;
    description?: string;
    path?: string;
    fingerprint?: string;
    method: string;
    host: string;
    changesData: boolean;
    hostApproved: boolean;
    definitionApproved: boolean;
    keys: Array<{ name: string; granted: boolean; stored: boolean }>;
    ready: boolean;
  }>;
  approver: { hosts: boolean; keys: boolean };
  waiting: { hosts: string[]; keys: string[] };
};

/** The final output of the eval and routine tools (the agent tools keep `SidekickChangeOutput`). */
export type SidekickOpOutput =
  | {
      type: "sidekick_changed";
      action: "created" | "updated";
      resource: SidekickResource;
      changed: string[];
      /** The approval tool's review of the skill after the decision (names and states only). */
      requests?: SidekickRequestReview;
      result: string;
    }
  | { type: "sidekick_unchanged"; result: string }
  | { type: "sidekick_changed_meanwhile"; result: string }
  | {
      type: "sidekick_eval_results";
      resource: Extract<SidekickResource, { type: "eval_run" }>;
      passThreshold: number;
      total: number;
      passed: number;
      failed: number;
      errored: number;
      open: number;
      stoppedEarly?: "not_started" | "time_limit";
      cases: Array<{
        id: string;
        name: string;
        state: SidekickCaseState;
        score?: number;
        question: string;
        expected: string;
        answer?: string;
        error?: string;
      }>;
      result: string;
    }
  | {
      type: "sidekick_schedule";
      action: "read" | "set" | "removed";
      resource: Extract<SidekickResource, { type: "routine" }>;
      schedule: string | null;
      next: string | null;
      timezone: string;
      result: string;
    }
  | {
      type: "sidekick_routine_run";
      resource: Extract<SidekickResource, { type: "routine" }>;
      state: "completed" | "failed" | "waiting_approval" | "running" | "not_started";
      sessionId?: string;
      error?: string;
      result: string;
    }
  | { type: "sidekick_no_access"; result: string }
  | { type: "sidekick_error"; result: string };

/** The preliminary outputs the two run tools yield while they work. */
export type SidekickProgress =
  | {
      type: "sidekick_eval_progress";
      evalRunId: string;
      evalSetId: string;
      total: number;
      done: number;
      cases: Array<{ id: string; name: string; state: SidekickCaseState; score?: number }>;
    }
  | { type: "sidekick_routine_progress"; routineId: string; state: string };

/** The `sidekick` block of the backend config payload. Absent on an older backend. */
export type SidekickConfig = {
  enabled: boolean;
  recommendedModel: string | null;
  agentId: string;
};
