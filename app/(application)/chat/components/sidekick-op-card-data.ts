/**
 * Pure helpers for the Sidekick's eval, routine and settings card (sidekick-op-card.tsx):
 * which parts it owns, what each tool call asks for in plain language, what
 * the tool returned, and the progress the two run tools yield while they
 * work. The shapes are the contract with the backend (lib/sidekick/types.ts);
 * no React, no fetch.
 */
import { cronWordsKey } from "@/components/sidekick/cron-wording";
import type { EmailTriggerRef, OpRefIds, OpRefNames, RoutineSettingsRef } from "@/components/sidekick/use-op-refs";
import { SIDEKICK_OP_PARTS } from "@/lib/sidekick/tool-names";
import { webSearchProviderLabel } from "@/lib/web-search-providers";
import type {
  SidekickRequestReview,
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

/** What the name lookups need (use-op-refs.ts). */
export const opRefIds = (kind: OpKind, input: unknown): OpRefIds => {
  const i = isRecord(input) ? input : {};
  const id = (v: unknown) => (typeof v === "string" && v ? v : undefined);
  switch (kind) {
    case "evalSetSave":
      return { evalSetId: id(i.evalSetId) };
    case "evalRun":
      // The set's cases: how many run, and the names of selected ones.
      return { agentId: id(i.agentId), evalSetId: id(i.evalSetId), casesOfSet: id(i.evalSetId) };
    case "routineSave":
      // An update keeps an omitted queue and automatic approval: the card
      // says what they are.
      return { agentId: id(i.agentId), routineId: id(i.routineId), settingsOf: id(i.routineId) };
    case "routineSchedule":
      // Setting a schedule starts runs: the card says what they may do unattended.
      return { routineId: id(i.routineId), ...(typeof i.cron === "string" && i.remove !== true ? { settingsOf: id(i.routineId) } : {}) };
    case "routineRun":
      return { routineId: id(i.routineId), settingsOf: id(i.routineId) };
    case "routineEmailTrigger":
      // Without senders the call keeps the trigger's current ones (or a new
      // trigger's empty list); switching off a routine without a trigger
      // changes nothing. Switching on starts runs: what they may do unattended.
      return {
        routineId: id(i.routineId),
        triggerOf: id(i.routineId),
        ...(i.enabled === true ? { settingsOf: id(i.routineId) } : {}),
      };
    default:
      return { routineId: id(i.routineId) };
  }
};

/**
 * The calls that start runs (run once, set a schedule, switch the e-mail
 * trigger on): Allow waits for the routine's automatic-approval setting, so
 * no run starts without the user having seen what its agent may do
 * unattended.
 */
export const opNeedsRoutineSettings = (kind: OpKind, input: unknown): boolean =>
  kind !== "routineSave" && !!opRefIds(kind, input).settingsOf;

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

/** What the lookups resolved; a missing name shows as the id. */
export type OpNames = OpRefNames;

/** The pass mark the backend uses when the call gives none. */
export const DEFAULT_PASS_THRESHOLD = 70;

/** The most cases one test run call runs; a call with more is refused. */
export const MAX_CASES_PER_RUN = 20;

type Check = (v: unknown) => boolean;
const isStr: Check = (v) => typeof v === "string";
const isBool: Check = (v) => typeof v === "boolean";
const isNum: Check = (v) => typeof v === "number" && Number.isFinite(v);
const isStrList: Check = (v) => strList(v) !== null;
/** Sender entries: addresses or *@domain globs; an empty entry is shown raw. */
const isSenderList: Check = (v) => !!strList(v)?.every((s) => s.trim() !== "");

/** A web search setting: a known provider with the name of its key, or null (the instance default). */
const isWebSearchSetting: Check = (v) =>
  v === null || (isRecord(v) && webSearchProviderLabel(v.provider) !== null && typeof v.variable === "string" && v.variable !== "");
const isModelSetting: Check = (v) => v === null || (typeof v === "string" && v !== "");

/** The input keys each tool knows, with the type it expects. Any other key, or a known key of another type, is a raw line. */
const KNOWN: Record<OpKind, Record<string, Check>> = {
  evalSetSave: { evalSetId: isStr, name: isStr, description: isStr, cases: Array.isArray },
  evalRun: { evalSetId: isStr, agentId: isStr, evalRunId: isStr, caseIds: isStrList, passThreshold: isNum, judgePrompt: isStr, name: isStr },
  routineSave: { routineId: isStr, name: isStr, description: isStr, agentId: isStr, steps: isStrList, queue: isStr, autoApproveTools: isBool },
  routineSchedule: { routineId: isStr, cron: isStr, remove: isBool },
  routineRun: { routineId: isStr, variables: isRecord },
  routineEmailTrigger: { routineId: isStr, enabled: isBool, allowedSenders: isSenderList },
  settingsSet: { web_search: isWebSearchSetting, recommended_model: isModelSetting },
  integrationDecide: { skill: isStr, decision: isStr, fingerprints: isRecord },
};
const CASE_KEYS: Record<string, Check> = { id: isStr, name: isStr, question: isStr, expected: isStr, description: isStr };

/**
 * What the approval card says for each tool: a title, one line per setting,
 * then a raw line for every key the card does not know or whose value has
 * an unexpected type (nothing is approved unseen), and the warnings.
 */
export function describeOp(kind: OpKind, input: unknown, t: Translator, names: OpNames = {}): OpDescription {
  const i = isRecord(input) ? input : {};
  const lines: OpLine[] = [];
  const warnings: string[] = [];
  const known = KNOWN[kind];
  /** The value when it has the expected type, else undefined (it is then a raw line). */
  const ok = (key: string): unknown => (i[key] !== undefined && known[key]?.(i[key]) ? i[key] : undefined);
  const text = (key: string): string => (typeof ok(key) === "string" ? (ok(key) as string) : "");
  const push = (line: OpLine) => lines.push(line);
  const routineName = names.routine || text("routineId");
  const agentName = names.agent || text("agentId");
  let title = "";

  switch (kind) {
    case "evalSetSave": {
      const updating = !!text("evalSetId");
      title = t(updating ? "op.evalSet.updateTitle" : "op.evalSet.createTitle", { name: text("name") });
      if (updating) push({ id: "evalSetId", label: t("op.evalSet.set"), value: names.evalSet || text("evalSetId") });
      if (ok("name") !== undefined) push({ id: "name", label: t("op.name"), value: text("name") });
      if (ok("description") !== undefined) push({ id: "description", label: t("op.descriptionLabel"), value: text("description"), long: true });
      const cases = (ok("cases") as unknown[] | undefined) ?? [];
      cases.forEach((raw, index) => {
        if (!isRecord(raw)) {
          push(raw_(`cases.${index}`, raw));
          return;
        }
        const field = (key: string) => (typeof raw[key] === "string" ? (raw[key] as string) : "");
        // An id counts only on an existing set: on a new one the backend
        // refuses it, so the case is not called an update and its id shows raw.
        const existing = updating && !!field("id");
        if ((raw.question === undefined && !existing) || !(typeof raw.expected === "string" && raw.expected.trim())) {
          // A new case needs a question, and every case an expected answer:
          // invalid input (the backend refuses it), shown as it came.
          push(raw_(`cases.${index}`, raw));
          return;
        }
        const parts = [
          // An existing case without a question keeps its conversation.
          raw.question === undefined ? t("op.evalSet.questionKept") : t("op.evalSet.question", { text: field("question") }),
          t("op.evalSet.expected", { text: field("expected") }),
        ];
        if (field("description")) parts.push(t("op.evalSet.caseDescription", { text: field("description") }));
        if (existing) parts.push(t("op.evalSet.existingCase"));
        push({
          id: `cases.${index}`,
          label: t("op.evalSet.case", { number: index + 1, name: field("name") }),
          value: parts.join("\n"),
          long: true,
        });
        for (const [key, value] of Object.entries(raw)) {
          if (value === undefined) continue;
          if (!CASE_KEYS[key]?.(value) || (key === "id" && !updating)) push(raw_(`cases.${index}.${key}`, value));
        }
      });
      break;
    }

    case "evalRun": {
      const setName = names.evalSet || text("evalSetId");
      title = t("op.evalRun.title", { set: setName, agent: agentName });
      if (ok("agentId") !== undefined) push({ id: "agentId", label: t("op.agent"), value: agentName });
      if (ok("evalSetId") !== undefined) push({ id: "evalSetId", label: t("op.evalSet.set"), value: setName });
      const caseIds = (ok("caseIds") as string[] | undefined) ?? [];
      // A re-run keeps the pass mark, judge and name its run stored; the
      // backend refuses them with evalRunId, so given ones show as given.
      const rerun = !!text("evalRunId");
      if (ok("caseIds") !== undefined || i.caseIds === undefined) {
        const list = caseIds.map((id) => names.caseNames?.get(id) || id).join(", ");
        push({
          id: "caseIds",
          label: t("op.evalRun.cases"),
          // Missing or empty means every case: of the set on a new run, of
          // the saved run on a re-run (the set's count does not tell then).
          value: rerun
            ? caseIds.length
              ? t("op.evalRun.rerunSomeCases", { count: caseIds.length, list })
              : t("op.evalRun.rerunAllCases")
            : caseIds.length
              ? t("op.evalRun.someCases", { count: caseIds.length, list })
              : names.caseCount !== undefined
                ? t("op.evalRun.allCasesCount", { count: names.caseCount })
                : t("op.evalRun.allCases"),
        });
      }
      if (ok("passThreshold") !== undefined || i.passThreshold === undefined) {
        push({
          id: "passThreshold",
          label: t("op.evalRun.passMark"),
          value:
            typeof ok("passThreshold") === "number"
              ? t("op.evalRun.passMarkValue", { value: ok("passThreshold") as number })
              : rerun
                ? t("op.evalRun.passMarkSaved")
                : t("op.evalRun.passMarkDefault", { value: DEFAULT_PASS_THRESHOLD }),
        });
      }
      if (text("name")) push({ id: "name", label: t("op.name"), value: text("name") });
      if (text("evalRunId")) push({ id: "evalRunId", label: t("op.evalRun.savedRun"), value: t("op.evalRun.savedRunValue", { id: text("evalRunId") }) });
      if (text("judgePrompt")) push({ id: "judgePrompt", label: t("op.evalRun.judgePrompt"), value: text("judgePrompt"), long: true });
      // A re-run keeps its own pass mark, judge and name: the backend
      // refuses a call that gives any of them.
      if (rerun && (i.passThreshold !== undefined || i.judgePrompt !== undefined || i.name !== undefined)) {
        warnings.push(t("op.evalRun.rerunRefused"));
      }
      // More cases than one call runs is refused: a selection longer than
      // that, or a new run of a larger set without one (a re-run runs the
      // cases its run stored, so the set's count does not tell).
      if (new Set(caseIds).size > MAX_CASES_PER_RUN) {
        warnings.push(t("op.evalRun.tooManySelected", { max: MAX_CASES_PER_RUN, count: new Set(caseIds).size }));
      } else if (!rerun && caseIds.length === 0 && names.caseCount !== undefined && names.caseCount > MAX_CASES_PER_RUN) {
        warnings.push(t("op.evalRun.tooManyCases", { max: MAX_CASES_PER_RUN, count: names.caseCount }));
      }
      warnings.push(t("op.evalRun.warnJudge"), t("op.evalRun.warnCost"), t("op.evalRun.warnTools"));
      break;
    }

    case "routineSave": {
      const updating = !!text("routineId");
      title = t(updating ? "op.routine.updateTitle" : "op.routine.createTitle", { name: text("name") });
      if (updating) push({ id: "routineId", label: t("op.routine.routine"), value: routineName });
      if (ok("name") !== undefined) push({ id: "name", label: t("op.name"), value: text("name") });
      if (ok("description") !== undefined) push({ id: "description", label: t("op.descriptionLabel"), value: text("description"), long: true });
      if (ok("agentId") !== undefined) push({ id: "agentId", label: t("op.agent"), value: agentName });
      ((ok("steps") as string[] | undefined) ?? []).forEach((step, index) =>
        push({ id: `steps.${index}`, label: t("op.routine.step", { number: index + 1 }), value: step, long: true }),
      );
      if (i.steps === undefined) {
        // An update keeps the stored steps; a new routine without steps is refused.
        push({ id: "steps", label: t("op.routine.steps"), value: t(updating ? "op.keptPlural" : "op.routine.stepsMissing") });
      }
      const settings = names.routineSettings;
      if (ok("queue") !== undefined || i.queue === undefined) {
        push({
          id: "queue",
          label: t("op.routine.queue"),
          // An update keeps the stored queue; without one (and on create) the
          // backend picks the instance's only queue.
          value:
            text("queue") ||
            (!updating
              ? t("op.routine.queueAuto")
              : settingValue(settings, t, (s) => (s.queue ? t("op.routine.queueKept", { name: s.queue }) : t("op.routine.queueAuto")))),
        });
      }
      const auto = ok("autoApproveTools");
      // On an update that omits the flag, the stored value stays.
      const kept = updating && i.autoApproveTools === undefined;
      if (auto !== undefined || i.autoApproveTools === undefined) {
        push({
          id: "autoApproveTools",
          label: t("op.routine.autoApprove"),
          value:
            auto === true
              ? t("op.routine.autoApproveYes")
              : auto === false || !updating
                ? t("op.routine.autoApproveNo")
                : settingValue(settings, t, (s) => t(s.autoApprove ? "op.routine.autoApproveKeptOn" : "op.routine.autoApproveKeptOff")),
        });
      }
      if (auto === true || (kept && settings?.status === "found" && settings.autoApprove)) warnings.push(t("op.routine.warnAutoApprove"));
      break;
    }

    case "routineSchedule": {
      const cron = ok("cron") as string | undefined;
      if (ok("remove") === true) {
        title = t("op.schedule.removeTitle", { name: routineName });
        push({ id: "remove", label: t("op.schedule.schedule"), value: t("op.schedule.remove") });
        // A cron sent with remove is not what happens: shown raw.
        if (cron !== undefined) push(raw_("cron", cron));
      } else if (cron !== undefined) {
        title = t("op.schedule.setTitle", { name: routineName });
        push({ id: "cron", label: t("op.schedule.schedule"), value: cron });
        const words = cronWordsKey(cron);
        if (words) push({ id: "cron.words", label: t("op.schedule.inWords"), value: t(words) });
        push({ id: "timezone", label: t("op.schedule.timezone"), value: t("op.schedule.serverTime") });
        push({ id: "runsAs", label: t("op.runsAs"), value: t("op.you") });
        runApproval(names.routineSettings, t, push, warnings);
      } else {
        title = t("op.schedule.readTitle", { name: routineName });
      }
      break;
    }

    case "routineRun": {
      title = t("op.run.title", { name: routineName });
      push({ id: "when", label: t("op.run.when"), value: t("op.run.now") });
      push({ id: "runsAs", label: t("op.runsAs"), value: t("op.you") });
      runApproval(names.routineSettings, t, push, warnings);
      const variables = ok("variables") as Record<string, unknown> | undefined;
      if (variables && Object.keys(variables).length) {
        for (const [key, value] of Object.entries(variables)) {
          const { text: shown, full } = rawValue(value);
          push({ id: `variables.${key}`, label: key, value: shown, ...(full !== undefined ? { full } : {}) });
        }
      } else if (variables || i.variables === undefined) {
        push({ id: "variables", label: t("op.run.variables"), value: t("op.run.noVariables") });
      }
      break;
    }

    case "settingsSet": {
      title = t("op.settings.title");
      const search = ok("web_search");
      if (search !== undefined) {
        const setting = search as { provider: string; variable: string } | null;
        push({
          id: "web_search",
          label: t("op.settings.webSearch"),
          value: setting
            ? t("op.settings.webSearchValue", { provider: webSearchProviderLabel(setting.provider) ?? setting.provider, variable: setting.variable })
            : t("op.settings.default"),
        });
      }
      const model = ok("recommended_model");
      if (model !== undefined) {
        push({ id: "recommended_model", label: t("op.settings.recommendedModel"), value: model === null ? t("op.settings.default") : (model as string) });
      }
      break;
    }

    case "integrationDecide":
      // The card itself shows the review (integration-approval.tsx); the title is all it takes from here.
      title = t("op.integration.title");
      break;

    case "routineEmailTrigger": {
      const enabled = ok("enabled") === true;
      title = t(enabled ? "op.email.onTitle" : "op.email.offTitle", { name: routineName });
      if (ok("enabled") === false && names.emailTrigger?.status === "none") {
        // Nothing to switch off: the backend changes nothing and saves no senders.
        push({
          id: "enabled",
          label: t("op.email.trigger"),
          value: t(i.allowedSenders !== undefined ? "op.email.noTriggerSenders" : "op.email.noTrigger"),
        });
        break;
      }
      if (ok("enabled") !== undefined || i.enabled === undefined) {
        push({ id: "enabled", label: t("op.email.trigger"), value: t(enabled ? "change.on" : "change.off") });
      }
      // Switching off with senders given: saved only when a trigger exists,
      // so until the lookup says so the card does not claim the list.
      const current = names.emailTrigger;
      const unsure = !enabled && i.allowedSenders !== undefined && (!current || current.status === "loading" || current.status === "failed");
      const outcome: SenderOutcome | null = unsure
        ? { kind: !current || current.status === "loading" ? "loading" : "failed" }
        : senderOutcome(i.allowedSenders, ok("allowedSenders") as string[] | undefined, current);
      if (outcome) {
        push({
          id: "allowedSenders",
          label: t("op.email.senders"),
          value:
            outcome.kind === "list"
              ? outcome.senders.join(", ")
              : outcome.kind === "anyone"
                ? t(outcome.isNew ? "op.email.anyoneNew" : "op.email.anyone")
                : t(outcome.kind === "loading" ? "op.email.sendersLoading" : "op.email.sendersFailed"),
        });
        if (enabled && outcome.kind === "anyone") warnings.push(t("op.email.warnOpen"));
      }
      if (enabled) runApproval(names.routineSettings, t, push, warnings);
      break;
    }
  }

  // Everything no line above speaks for: raw key, raw value.
  for (const [key, value] of Object.entries(i)) {
    if (value !== undefined && !known[key]?.(value)) push(raw_(key, value));
  }
  return { title, lines, warnings };
}

/** A line's value from the routine's settings: loading, failed, or what `found` says. */
function settingValue(
  settings: RoutineSettingsRef | undefined,
  t: Translator,
  found: (s: Extract<RoutineSettingsRef, { status: "found" }>) => string,
): string {
  if (!settings || settings.status === "loading") return t("op.routine.settingLoading");
  if (settings.status === "failed") return t("op.routine.settingFailed");
  return found(settings);
}

/**
 * On a call that starts runs: whether the routine approves tools
 * automatically, with the save card's warning when it does.
 */
function runApproval(settings: RoutineSettingsRef | undefined, t: Translator, push: (line: OpLine) => void, warnings: string[]) {
  push({
    // Not an input key of these calls: an id no raw line can take.
    id: "routine.autoApprove",
    label: t("op.routine.autoApprove"),
    value: settingValue(settings, t, (s) => t(s.autoApprove ? "op.routine.autoApproveYes" : "op.routine.autoApproveNo")),
  });
  if (settings?.status === "found" && settings.autoApprove) warnings.push(t("op.routine.warnAutoApprove"));
}

type SenderOutcome =
  | { kind: "list"; senders: string[] }
  | { kind: "anyone"; isNew: boolean }
  | { kind: "loading" }
  | { kind: "failed" };

/**
 * Who may send after the call: the given list (empty = anyone); or, when the
 * call leaves senders out, the trigger's current list, and a new trigger's
 * empty list (anyone). Null when the given value is malformed (a raw line).
 */
function senderOutcome(given: unknown, valid: string[] | undefined, current: EmailTriggerRef | undefined): SenderOutcome | null {
  if (given !== undefined) {
    if (!valid) return null;
    return valid.length ? { kind: "list", senders: valid } : { kind: "anyone", isNew: false };
  }
  if (!current || current.status === "loading") return { kind: "loading" };
  if (current.status === "failed") return { kind: "failed" };
  if (current.status === "none") return { kind: "anyone", isNew: true };
  return current.senders.length ? { kind: "list", senders: current.senders } : { kind: "anyone", isNew: false };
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
    case "sidekick_settings":
    case "skill":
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
        ...(readRequestReview(o.requests) ? { requests: readRequestReview(o.requests)! } : {}),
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
    case "sidekick_unchanged":
    case "sidekick_changed_meanwhile":
      return { type: o.type, result };
    default:
      return null;
  }
}

/** The review a save or approval result carries, or null when it is absent or not that shape. */
function readRequestReview(v: unknown): SidekickRequestReview | null {
  if (!isRecord(v) || !Array.isArray(v.actions) || !isRecord(v.approver)) return null;
  const waiting = isRecord(v.waiting) ? v.waiting : {};
  const list = (x: unknown) => (Array.isArray(x) ? x.map(String) : []);
  return {
    actions: v.actions.filter(isRecord).map((a) => ({
      action: str(a.action),
      ...(optStr(a.description) !== undefined ? { description: optStr(a.description) } : {}),
      ...(optStr(a.path) !== undefined ? { path: optStr(a.path) } : {}),
      ...(optStr(a.fingerprint) !== undefined ? { fingerprint: optStr(a.fingerprint) } : {}),
      method: str(a.method),
      host: str(a.host),
      changesData: a.changesData === true,
      hostApproved: a.hostApproved === true,
      definitionApproved: a.definitionApproved === true,
      keys: (Array.isArray(a.keys) ? a.keys : []).filter(isRecord).map((k) => ({ name: str(k.name), granted: k.granted === true, stored: k.stored === true })),
      ready: a.ready === true,
    })),
    approver: { hosts: v.approver.hosts === true, keys: v.approver.keys === true },
    waiting: { hosts: list(waiting.hosts), keys: list(waiting.keys) },
  };
}

/** The fingerprints an approval call names, by action; null when the input has none or one is not text. */
export function readFingerprints(input: unknown): Record<string, string> | null {
  const raw = isRecord(input) && isRecord(input.fingerprints) ? input.fingerprints : null;
  if (!raw) return null;
  const out: Record<string, string> = {};
  for (const [name, value] of Object.entries(raw)) {
    if (typeof value !== "string") return null;
    out[name] = value;
  }
  return out;
}

/**
 * True when the actions a card displayed are exactly the ones the call
 * approves: the same names with the same fingerprints, and at least one.
 * What is shown is then what is approved.
 */
export function fingerprintsMatch(displayed: Array<{ action: string; fingerprint: string }>, expected: Record<string, string> | null): boolean {
  if (!expected) return false;
  const names = Object.keys(expected);
  if (names.length === 0 || names.length !== displayed.length) return false;
  const shown = new Map(displayed.map((d) => [d.action, d.fingerprint]));
  return shown.size === displayed.length && names.every((n) => shown.get(n) === expected[n]);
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
