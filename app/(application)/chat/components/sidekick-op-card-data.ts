/**
 * Pure helpers for the Sidekick's eval and routine card (sidekick-op-card.tsx):
 * which parts it owns, what each tool call asks for in plain language, what
 * the tool returned, and the progress the two run tools yield while they
 * work. The shapes are the contract with the backend (lib/sidekick/types.ts);
 * no React, no fetch.
 */
import { cronWordsKey } from "@/components/sidekick/cron-wording";
import { SIDEKICK_OP_PARTS } from "@/lib/sidekick/tool-names";
import type {
  SidekickCaseState,
  SidekickOpOutput,
  SidekickProgress,
  SidekickResource,
} from "@/lib/sidekick/types";

import { rawValue } from "./sidekick-card-lines";
import type { Tr } from "./sidekick-change-card-data";

export type OpKind = keyof typeof SIDEKICK_OP_PARTS;

/** A translator bound to the `sidekick` namespace. */
export type Translator = Tr;

const KIND_BY_PART = new Map<string, OpKind>(
  (Object.entries(SIDEKICK_OP_PARTS) as Array<[OpKind, string]>).map(([kind, type]) => [type, kind]),
);

export const sidekickOpKind = (part: { type?: string } | null | undefined): OpKind | null =>
  (part?.type && KIND_BY_PART.get(part.type)) || null;

export const isSidekickOpPart = (part: { type?: string } | null | undefined): boolean => sidekickOpKind(part) !== null;

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === "string" ? v : v == null ? "" : String(v));
const strList = (v: unknown): string[] | null => (Array.isArray(v) && v.every((x) => typeof x === "string") ? v : null);

/** The tool input as a record ({} while it streams or when it is not one). */
export const opInput = (part: { input?: unknown }): Record<string, unknown> => (isRecord(part.input) ? part.input : {});

/** A schedule call with neither `cron` nor `remove` only reads: it never asks. */
export const isScheduleRead = (kind: OpKind, input: unknown): boolean => {
  if (kind !== "routineSchedule") return false;
  const i = isRecord(input) ? input : {};
  return typeof i.cron !== "string" && i.remove !== true;
};

/** The ids a call refers to, for the name lookups (use-op-refs.ts). */
export const opRefIds = (kind: OpKind, input: unknown): { agentId?: string; evalSetId?: string; routineId?: string } => {
  const i = isRecord(input) ? input : {};
  const id = (v: unknown) => (typeof v === "string" && v ? v : undefined);
  switch (kind) {
    case "evalSetSave":
      return { evalSetId: id(i.evalSetId) };
    case "evalRun":
      return { agentId: id(i.agentId), evalSetId: id(i.evalSetId) };
    case "routineSave":
      return { agentId: id(i.agentId), routineId: id(i.routineId) };
    default:
      return { routineId: id(i.routineId) };
  }
};

/* ---------------------------------------------------------------------------
 * Plain-language lines
 * ------------------------------------------------------------------------- */

export type OpLine = {
  /** The input key (sub-keyed, e.g. "cases.0", "variables.topic"). */
  id: string;
  label: string;
  value: string;
  /** Set when `value` was shortened: the whole value, shown on request. */
  full?: string;
  /** Free text (a step, a case): shown as a text block. */
  long?: boolean;
};

export type OpDescription = { title: string; lines: OpLine[]; warnings: string[] };

/** Display names for the ids in the call; a missing one shows as the id. */
export type OpNames = { agent?: string; evalSet?: string; routine?: string };

/** The pass mark the backend uses when the call gives none. */
export const DEFAULT_PASS_THRESHOLD = 70;

/**
 * What the approval card says for each tool: a title, one line per setting,
 * then a raw line for every key the card does not know (nothing is approved
 * unseen), and the warnings the spec asks for.
 */
export function describeOp(kind: OpKind, input: unknown, t: Translator, names: OpNames = {}): OpDescription {
  const i = isRecord(input) ? input : {};
  const lines: OpLine[] = [];
  const warnings: string[] = [];
  const covered = new Set<string>();
  const cover = (...keys: string[]) => keys.forEach((k) => covered.add(k));
  const push = (line: OpLine) => lines.push(line);
  const text = (key: string) => (typeof i[key] === "string" ? (i[key] as string) : "");
  const routineName = names.routine || text("routineId");
  const agentName = names.agent || text("agentId");
  let title = "";

  switch (kind) {
    case "evalSetSave": {
      cover("evalSetId", "name", "description", "cases");
      const updating = !!text("evalSetId");
      title = t(updating ? "op.evalSet.updateTitle" : "op.evalSet.createTitle", { name: text("name") });
      if (updating) push({ id: "evalSetId", label: t("op.evalSet.set"), value: names.evalSet || text("evalSetId") });
      push({ id: "name", label: t("op.name"), value: text("name") });
      if (typeof i.description === "string") push({ id: "description", label: t("op.descriptionLabel"), value: i.description, long: true });
      const cases = Array.isArray(i.cases) ? i.cases : [];
      cases.forEach((raw, index) => {
        const c = isRecord(raw) ? raw : {};
        const parts = [
          t("op.evalSet.question", { text: str(c.question) }),
          t("op.evalSet.expected", { text: str(c.expected) }),
        ];
        if (typeof c.description === "string" && c.description) parts.push(t("op.evalSet.caseDescription", { text: c.description }));
        if (typeof c.id === "string" && c.id) parts.push(t("op.evalSet.existingCase"));
        push({
          id: `cases.${index}`,
          label: t("op.evalSet.case", { number: index + 1, name: str(c.name) }),
          value: parts.join("\n"),
          long: true,
        });
        for (const [key, value] of Object.entries(c)) {
          if (value !== undefined && !["id", "name", "question", "expected", "description"].includes(key)) {
            push(raw_(`cases.${index}.${key}`, value));
          }
        }
      });
      if (i.cases !== undefined && !Array.isArray(i.cases)) push(raw_("cases", i.cases));
      break;
    }

    case "evalRun": {
      cover("evalSetId", "agentId", "caseIds", "passThreshold", "judgePrompt", "name", "evalRunId");
      const setName = names.evalSet || text("evalSetId");
      title = t("op.evalRun.title", { set: setName, agent: agentName });
      push({ id: "agentId", label: t("op.agent"), value: agentName });
      push({ id: "evalSetId", label: t("op.evalSet.set"), value: setName });
      const caseIds = strList(i.caseIds);
      push({
        id: "caseIds",
        label: t("op.evalRun.cases"),
        value: caseIds && caseIds.length ? t("op.evalRun.someCases", { count: caseIds.length }) : t("op.evalRun.allCases"),
      });
      if (i.caseIds !== undefined && !caseIds) push(raw_("caseIds", i.caseIds));
      push({
        id: "passThreshold",
        label: t("op.evalRun.passMark"),
        value:
          typeof i.passThreshold === "number"
            ? t("op.evalRun.passMarkValue", { value: i.passThreshold })
            : t("op.evalRun.passMarkDefault", { value: DEFAULT_PASS_THRESHOLD }),
      });
      if (i.passThreshold !== undefined && typeof i.passThreshold !== "number") push(raw_("passThreshold", i.passThreshold));
      if (text("name")) push({ id: "name", label: t("op.name"), value: text("name") });
      if (text("evalRunId")) push({ id: "evalRunId", label: t("op.evalRun.savedRun"), value: t("op.evalRun.savedRunValue", { id: text("evalRunId") }) });
      if (text("judgePrompt")) push({ id: "judgePrompt", label: t("op.evalRun.judgePrompt"), value: text("judgePrompt"), long: true });
      warnings.push(t("op.evalRun.warnJudge"), t("op.evalRun.warnCost"), t("op.evalRun.warnTools"));
      break;
    }

    case "routineSave": {
      cover("routineId", "name", "description", "agentId", "steps", "queue", "autoApproveTools");
      const updating = !!text("routineId");
      title = t(updating ? "op.routine.updateTitle" : "op.routine.createTitle", { name: text("name") });
      if (updating) push({ id: "routineId", label: t("op.routine.routine"), value: routineName });
      push({ id: "name", label: t("op.name"), value: text("name") });
      if (typeof i.description === "string") push({ id: "description", label: t("op.descriptionLabel"), value: i.description, long: true });
      push({ id: "agentId", label: t("op.agent"), value: agentName });
      const steps = strList(i.steps);
      steps?.forEach((step, index) =>
        push({ id: `steps.${index}`, label: t("op.routine.step", { number: index + 1 }), value: step, long: true }),
      );
      if (i.steps !== undefined && !steps) push(raw_("steps", i.steps));
      push({
        id: "queue",
        label: t("op.routine.queue"),
        value: text("queue") || t(updating ? "op.kept" : "op.routine.queueAuto"),
      });
      const auto = i.autoApproveTools;
      push({
        id: "autoApproveTools",
        label: t("op.routine.autoApprove"),
        value:
          auto === true
            ? t("op.routine.autoApproveYes")
            : auto === false || !updating
              ? t("op.routine.autoApproveNo")
              : t("op.kept"),
      });
      if (auto !== undefined && typeof auto !== "boolean") push(raw_("autoApproveTools", auto));
      if (auto === true) warnings.push(t("op.routine.warnAutoApprove"));
      break;
    }

    case "routineSchedule": {
      cover("routineId", "remove");
      if (i.remove === true) {
        title = t("op.schedule.removeTitle", { name: routineName });
        push({ id: "remove", label: t("op.schedule.schedule"), value: t("op.schedule.remove") });
      } else if (typeof i.cron === "string") {
        cover("cron");
        title = t("op.schedule.setTitle", { name: routineName });
        push({ id: "cron", label: t("op.schedule.schedule"), value: i.cron });
        const words = cronWordsKey(i.cron);
        if (words) push({ id: "cron.words", label: t("op.schedule.inWords"), value: t(words) });
        push({ id: "timezone", label: t("op.schedule.timezone"), value: t("op.schedule.serverTime") });
        push({ id: "runsAs", label: t("op.runsAs"), value: t("op.you") });
      } else {
        title = t("op.schedule.readTitle", { name: routineName });
      }
      break;
    }

    case "routineRun": {
      cover("routineId", "variables");
      title = t("op.run.title", { name: routineName });
      push({ id: "when", label: t("op.run.when"), value: t("op.run.now") });
      push({ id: "runsAs", label: t("op.runsAs"), value: t("op.you") });
      if (isRecord(i.variables) && Object.keys(i.variables).length) {
        for (const [key, value] of Object.entries(i.variables)) {
          const { text: shown, full } = rawValue(value);
          push({ id: `variables.${key}`, label: key, value: shown, ...(full !== undefined ? { full } : {}) });
        }
      } else if (i.variables === undefined || isRecord(i.variables)) {
        push({ id: "variables", label: t("op.run.variables"), value: t("op.run.noVariables") });
      } else {
        push(raw_("variables", i.variables));
      }
      break;
    }

    case "routineEmailTrigger": {
      cover("routineId", "enabled", "allowedSenders");
      const enabled = i.enabled === true;
      title = t(enabled ? "op.email.onTitle" : "op.email.offTitle", { name: routineName });
      push({ id: "enabled", label: t("op.email.trigger"), value: t(enabled ? "change.on" : "change.off") });
      if (i.enabled !== undefined && typeof i.enabled !== "boolean") push(raw_("enabled", i.enabled));
      const senders = strList(i.allowedSenders);
      push({
        id: "allowedSenders",
        label: t("op.email.senders"),
        value: senders ? (senders.length ? senders.join(", ") : t("op.email.anyone")) : t("op.email.sendersKept"),
      });
      if (i.allowedSenders !== undefined && !senders) push(raw_("allowedSenders", i.allowedSenders));
      break;
    }
  }

  // Everything no line above speaks for: raw key, raw value.
  for (const [key, value] of Object.entries(i)) {
    if (value !== undefined && !covered.has(key)) push(raw_(key, value));
  }
  return { title, lines, warnings };
}

function raw_(id: string, value: unknown): OpLine {
  const { text, full } = rawValue(value);
  return full !== undefined ? { id, label: id, value: text, full } : { id, label: id, value: text };
}

/* ---------------------------------------------------------------------------
 * Outputs
 * ------------------------------------------------------------------------- */

const parse = (value: unknown): Record<string, unknown> | null => {
  let v = value;
  if (typeof v === "string") {
    try {
      v = JSON.parse(v);
    } catch {
      return null;
    }
  }
  return isRecord(v) && typeof v.type === "string" ? v : null;
};

const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const optNum = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
const optStr = (v: unknown): string | undefined => (typeof v === "string" ? v : undefined);
const CASE_STATES = new Set<SidekickCaseState>(["waiting", "running", "passed", "failed", "error"]);
const caseState = (v: unknown): SidekickCaseState =>
  CASE_STATES.has(v as SidekickCaseState) ? (v as SidekickCaseState) : "waiting";

function readResource(v: unknown): SidekickResource | null {
  if (!isRecord(v)) return null;
  const id = str(v.id);
  const label = str(v.label);
  switch (v.type) {
    case "agent":
    case "eval_set":
    case "routine":
      return { type: v.type, id, label };
    case "eval_run":
      return { type: "eval_run", id, label, evalSetId: str(v.evalSetId) };
    default:
      return null;
  }
}

const routineResource = (v: unknown) => {
  const r = readResource(v);
  return r?.type === "routine" ? r : null;
};

/** The call's final output, or null when there is none yet, it is progress, or it is not ours. */
export function readOpOutput(part: unknown): SidekickOpOutput | null {
  const p = part as { state?: unknown; preliminary?: unknown; output?: unknown } | null;
  if (!p || p.state !== "output-available" || p.preliminary === true) return null;
  const o = parse(p.output);
  if (!o) return null;
  const result = str(o.result);
  switch (o.type) {
    case "sidekick_changed": {
      const resource = readResource(o.resource);
      if (!resource) return null;
      return {
        type: "sidekick_changed",
        action: o.action === "created" ? "created" : "updated",
        resource,
        changed: Array.isArray(o.changed) ? o.changed.map(String) : [],
        result,
      };
    }
    case "sidekick_eval_results": {
      const resource = readResource(o.resource);
      if (resource?.type !== "eval_run") return null;
      return {
        type: "sidekick_eval_results",
        resource,
        passThreshold: num(o.passThreshold),
        total: num(o.total),
        passed: num(o.passed),
        failed: num(o.failed),
        errored: num(o.errored),
        open: num(o.open),
        ...(o.stoppedEarly === "not_started" || o.stoppedEarly === "time_limit" ? { stoppedEarly: o.stoppedEarly } : {}),
        cases: (Array.isArray(o.cases) ? o.cases : []).filter(isRecord).map((c) => ({
          id: str(c.id),
          name: str(c.name),
          state: caseState(c.state),
          ...(optNum(c.score) !== undefined ? { score: optNum(c.score) } : {}),
          question: str(c.question),
          expected: str(c.expected),
          ...(optStr(c.answer) !== undefined ? { answer: optStr(c.answer) } : {}),
          ...(optStr(c.error) !== undefined ? { error: optStr(c.error) } : {}),
        })),
        result,
      };
    }
    case "sidekick_schedule": {
      const resource = routineResource(o.resource);
      if (!resource) return null;
      return {
        type: "sidekick_schedule",
        action: o.action === "set" || o.action === "removed" ? o.action : "read",
        resource,
        schedule: typeof o.schedule === "string" && o.schedule ? o.schedule : null,
        next: typeof o.next === "string" && o.next ? o.next : null,
        timezone: str(o.timezone),
        result,
      };
    }
    case "sidekick_routine_run": {
      const resource = routineResource(o.resource);
      if (!resource) return null;
      const states = ["completed", "failed", "waiting_approval", "running", "not_started"] as const;
      const state = states.find((s) => s === o.state) ?? "running";
      return {
        type: "sidekick_routine_run",
        resource,
        state,
        ...(optStr(o.sessionId) ? { sessionId: optStr(o.sessionId) } : {}),
        ...(optStr(o.error) ? { error: optStr(o.error) } : {}),
        result,
      };
    }
    case "sidekick_no_access":
    case "sidekick_error":
      return { type: o.type, result };
    default:
      return null;
  }
}

/** The progress a run tool reports while it works (a preliminary output), or null. */
export function readOpProgress(part: unknown): SidekickProgress | null {
  const p = part as { state?: unknown; preliminary?: unknown; output?: unknown } | null;
  if (!p || p.state !== "output-available" || p.preliminary !== true) return null;
  const o = parse(p.output);
  if (!o) return null;
  if (o.type === "sidekick_eval_progress") {
    return {
      type: "sidekick_eval_progress",
      evalRunId: str(o.evalRunId),
      evalSetId: str(o.evalSetId),
      total: num(o.total),
      done: num(o.done),
      cases: (Array.isArray(o.cases) ? o.cases : []).filter(isRecord).map((c) => ({
        id: str(c.id),
        name: str(c.name),
        state: caseState(c.state),
        ...(optNum(c.score) !== undefined ? { score: optNum(c.score) } : {}),
      })),
    };
  }
  if (o.type === "sidekick_routine_progress") {
    return { type: "sidekick_routine_progress", routineId: str(o.routineId), state: str(o.state) };
  }
  return null;
}
