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

/** The `sidekick` block of the backend config payload. Absent on an older backend. */
export type SidekickConfig = {
  enabled: boolean;
  recommendedModel: string | null;
  agentId: string;
};
