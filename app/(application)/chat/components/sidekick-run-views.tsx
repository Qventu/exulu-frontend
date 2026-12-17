"use client";

/**
 * The live views of the Sidekick's two long-running tools, rendered by the
 * op card (sidekick-op-card.tsx):
 *
 *   test run      while it works: one row per case from the latest
 *                 `sidekick_eval_progress` (each value carries every case,
 *                 so nothing accumulates; rows keep the value's order) and
 *                 "n of m done". At the end (`sidekick_eval_results`): the
 *                 summary, the rows, each opening to the question, the
 *                 expected answer, the agent's answer (when it gave text)
 *                 and any error; a note when a text may have been cut (the
 *                 backend shortens them, ending in "…"); a notice when the Sidekick
 *                 stopped early; "Open results".
 *   routine run   while it works: the current state in words. At the end:
 *                 the outcome, the error, a notice when it waits for an
 *                 approval or may still finish; a jump to the routine.
 *   interrupted   a run part left unfinished in a reloaded session.
 *
 * Leaf components fed by the part: a progress update re-renders the card,
 * never the chat around it. A case's state is its icon's shape plus a text
 * alternative; colour is never the only signal.
 */

import { useTranslations } from "next-intl";
import * as React from "react";

import { AlertTriangle, CheckCircle2, ChevronRight, Circle, Clock, Info, Loader2, XCircle } from "@/components/icons";
import { resourceHref } from "@/lib/sidekick/resource-href";
import type { SidekickCaseState, SidekickOpOutput, SidekickProgress } from "@/lib/sidekick/types";
import { cn } from "@/lib/utils";

import { JumpButton, JumpLink, StatusLine, TextBlock } from "./sidekick-card-parts";

type EvalProgress = Extract<SidekickProgress, { type: "sidekick_eval_progress" }>;
type EvalResults = Extract<SidekickOpOutput, { type: "sidekick_eval_results" }>;
type EvalCase = EvalResults["cases"][number];
type RoutineProgress = Extract<SidekickProgress, { type: "sidekick_routine_progress" }>;
type RoutineRunOutput = Extract<SidekickOpOutput, { type: "sidekick_routine_run" }>;

/* ---------------------------------------------------------------------------
 * A case's state
 * ------------------------------------------------------------------------- */

const CASE_ICONS: Record<SidekickCaseState, { Icon: typeof Circle; className: string; spins?: boolean }> = {
  waiting: { Icon: Circle, className: "text-muted-foreground" },
  running: { Icon: Loader2, className: "text-muted-foreground", spins: true },
  passed: { Icon: CheckCircle2, className: "text-success" },
  failed: { Icon: XCircle, className: "text-destructive" },
  // Could not be run or graded: not a fail.
  error: { Icon: AlertTriangle, className: "text-warning" },
};

/** `still`: in a final result nothing moves any more, so "running" does not spin. */
function CaseStateIcon({ state, still = false }: { state: SidekickCaseState; still?: boolean }) {
  const t = useTranslations("sidekick");
  const { Icon, className, spins } = CASE_ICONS[state];
  return (
    <Icon
      role="img"
      aria-label={t(`run.state.${state}`)}
      className={cn("size-4 shrink-0", className, spins && !still && "animate-spin")}
    />
  );
}

function CaseScore({ score }: { score?: number }) {
  const t = useTranslations("sidekick");
  if (score === undefined) return null;
  return <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{t("run.score", { score: Math.round(score) })}</span>;
}

/* ---------------------------------------------------------------------------
 * Test run
 * ------------------------------------------------------------------------- */

/**
 * The backend cuts long case texts and ends them with "…". A text may also
 * end in "…" on its own, so the note says texts *may* have been shortened.
 */
const isCut = (text: string | undefined) => !!text?.endsWith("…");
const hasCutText = (cases: EvalCase[]) =>
  cases.some((c) => isCut(c.question) || isCut(c.expected) || isCut(c.answer) || isCut(c.error));

export const EvalRunView = React.memo(function EvalRunView({
  progress,
  output,
}: {
  progress?: EvalProgress;
  output?: EvalResults;
}) {
  if (output) return <EvalResultsView output={output} />;
  if (progress) return <EvalProgressView progress={progress} />;
  return null;
});

function EvalProgressView({ progress }: { progress: EvalProgress }) {
  const t = useTranslations("sidekick");
  return (
    <div className="my-2 space-y-3 rounded-lg border border-border bg-card p-4">
      <div role="status" className="flex items-center gap-2 text-sm">
        <Loader2 aria-hidden="true" className="size-4 shrink-0 animate-spin text-muted-foreground" />
        <span className="font-medium">{t("working.tool", { label: t("tools.evalRun") })}</span>
        {progress.total > 0 && (
          <span className="ml-auto text-xs tabular-nums text-muted-foreground">
            {t("run.done", { done: Math.min(progress.done, progress.total), total: progress.total })}
          </span>
        )}
      </div>
      {progress.cases.length > 0 && (
        <ul aria-label={t("run.cases")} className="divide-y divide-border rounded-md border border-border">
          {progress.cases.map((c, index) => (
            <li key={c.id || index} className="flex items-center gap-2 px-3 py-2 text-sm">
              <CaseStateIcon state={c.state} />
              <span className="min-w-0 flex-1 truncate">{c.name || c.id}</span>
              <CaseScore score={c.score} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function EvalResultsView({ output }: { output: EvalResults }) {
  const t = useTranslations("sidekick");
  const notStarted = output.stoppedEarly === "not_started";
  const allPassed = output.total > 0 && output.passed === output.total;
  const SummaryIcon = notStarted || !allPassed ? (output.failed > 0 ? XCircle : AlertTriangle) : CheckCircle2;
  const summaryTone = notStarted || !allPassed ? (output.failed > 0 ? "text-destructive" : "text-warning") : "text-success";
  const counts = [
    output.failed > 0 ? t("run.failedCount", { count: output.failed }) : null,
    output.errored > 0 ? t("run.erroredCount", { count: output.errored }) : null,
    output.open > 0 ? t("run.openCount", { count: output.open }) : null,
  ].filter((c): c is string => !!c);

  return (
    <div className="my-2 space-y-3 rounded-lg border border-border bg-card p-4">
      <div className="flex items-start gap-3">
        <SummaryIcon aria-hidden="true" className={cn("mt-0.5 size-4 shrink-0", summaryTone)} />
        <div role="status" className="min-w-0 space-y-1">
          <p className="text-sm font-medium">{output.resource.label || t("run.evalTitle")}</p>
          {!notStarted && (
            <>
              <p className="text-sm">{t("run.summary", { passed: output.passed, total: output.total, passMark: output.passThreshold })}</p>
              {counts.length > 0 && (
                <p className="flex flex-wrap gap-x-3 text-xs text-muted-foreground">
                  {counts.map((c) => (
                    <span key={c}>{c}</span>
                  ))}
                </p>
              )}
            </>
          )}
        </div>
      </div>
      {!notStarted && hasCutText(output.cases) && <p className="text-xs text-muted-foreground">{t("run.textsCut")}</p>}
      {output.stoppedEarly && (
        <Notice text={t(notStarted ? "run.notStarted" : "run.timeLimit")} />
      )}
      {!notStarted && output.cases.length > 0 && (
        <ul aria-label={t("run.cases")} className="divide-y divide-border rounded-md border border-border">
          {output.cases.map((c, index) => (
            <ResultRow key={c.id || index} c={c} />
          ))}
        </ul>
      )}
      <JumpButton resource={output.resource} />
    </div>
  );
}

function ResultRow({ c }: { c: EvalCase }) {
  const t = useTranslations("sidekick");
  const [open, setOpen] = React.useState(false);
  const panelId = React.useId();
  return (
    <li className="text-sm">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen((o) => !o)}
        className="flex min-h-11 w-full items-center gap-2 px-3 py-2 text-left hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-0"
      >
        <ChevronRight aria-hidden="true" className={cn("size-3.5 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none", open && "rotate-90")} />
        <CaseStateIcon state={c.state} still />
        <span className="min-w-0 flex-1 truncate">{c.name || c.id}</span>
        <CaseScore score={c.score} />
      </button>
      {open && (
        <div id={panelId} className="space-y-1.5 px-3 pb-3">
          <TextBlock caption={t("run.question")} text={c.question || t("change.empty")} />
          <TextBlock caption={t("run.expected")} text={c.expected || t("change.empty")} muted />
          {/* No text answer: the error line says so; no empty answer block. */}
          {c.answer && <TextBlock caption={t("run.answer")} text={c.answer} />}
          {c.error && <TextBlock caption={t("run.error")} text={c.error} />}
        </div>
      )}
    </li>
  );
}

function Notice({ text, neutral = false }: { text: string; neutral?: boolean }) {
  const Icon = neutral ? Info : AlertTriangle;
  return (
    <p
      className={cn(
        "flex items-start gap-2 rounded-md border px-3 py-2 text-sm",
        neutral ? "border-border bg-muted/40" : "border-warning/40 bg-warning/5",
      )}
    >
      <Icon aria-hidden="true" className={cn("mt-0.5 size-4 shrink-0", neutral ? "text-muted-foreground" : "text-warning")} />
      <span>{text}</span>
    </p>
  );
}

/* ---------------------------------------------------------------------------
 * Routine run
 * ------------------------------------------------------------------------- */

/**
 * The states the run tool yields (routine-tools.ts): "queued" first, right
 * after the run was queued, then each run state (routineRuns) as it changes,
 * the final ones included just before the result. Any other state reads as
 * following the run, which claims nothing about it.
 */
const PROGRESS_KEYS: Record<string, string> = {
  queued: "run.routine.progressWaiting",
  waiting: "run.routine.progressWaiting",
  delayed: "run.routine.progressWaiting",
  active: "run.routine.progressActive",
  waiting_approval: "run.routine.progressApproval",
  paused: "run.routine.progressPaused",
  completed: "run.routine.progressFinishing",
  failed: "run.routine.progressFinishing",
  cancelled: "run.routine.progressFinishing",
};

export const RoutineRunView = React.memo(function RoutineRunView({
  progress,
  output,
}: {
  progress?: RoutineProgress;
  output?: RoutineRunOutput;
}) {
  const t = useTranslations("sidekick");
  if (output) return <RoutineResultView output={output} />;
  if (!progress) return null;
  const key = Object.hasOwn(PROGRESS_KEYS, progress.state) ? PROGRESS_KEYS[progress.state] : "run.routine.progressOther";
  return <StatusLine icon="spinner" text={t(key)} />;
});

const ROUTINE_OUTCOMES: Record<
  RoutineRunOutput["state"],
  { Icon: typeof Circle; className: string; lead: string; notice?: string; neutralNotice?: boolean }
> = {
  completed: { Icon: CheckCircle2, className: "text-success", lead: "run.routine.completed" },
  failed: { Icon: XCircle, className: "text-destructive", lead: "run.routine.failed" },
  waiting_approval: {
    Icon: AlertTriangle,
    className: "text-warning",
    lead: "run.routine.waitingApproval",
    notice: "run.routine.waitingApprovalNotice",
  },
  // Still running after the wait, or a run that cannot be followed: the
  // notice stays neutral and the backend's text (shown above) says which.
  running: { Icon: Clock, className: "text-muted-foreground", lead: "run.routine.running", notice: "run.routine.runningNotice", neutralNotice: true },
  not_started: {
    Icon: AlertTriangle,
    className: "text-warning",
    lead: "run.routine.notStarted",
    notice: "run.routine.notStartedNotice",
  },
};

function RoutineResultView({ output }: { output: RoutineRunOutput }) {
  const t = useTranslations("sidekick");
  const { Icon, className, lead, notice, neutralNotice } = ROUTINE_OUTCOMES[output.state];
  const name = output.resource.label || output.resource.id;
  return (
    <div className={cn("my-2 space-y-3 rounded-lg border bg-card p-4", output.state === "failed" ? "border-destructive/40" : "border-border")}>
      <div className="flex items-start gap-3">
        <Icon aria-hidden="true" className={cn("mt-0.5 size-4 shrink-0", className)} />
        <div role="status" className="min-w-0 space-y-1">
          <p className="text-sm font-medium">{t(lead, { name })}</p>
          {output.result && <p className="whitespace-pre-wrap text-xs text-muted-foreground">{output.result}</p>}
        </div>
      </div>
      {notice && <Notice text={t(notice)} neutral={neutralNotice} />}
      {output.error && <TextBlock caption={t("run.error")} text={output.error} />}
      <JumpButton resource={output.resource} />
    </div>
  );
}

/* ---------------------------------------------------------------------------
 * Interrupted
 * ------------------------------------------------------------------------- */

/**
 * A run part that never reached its final output and was not seen working in
 * this page session: its stream is gone, so it says so instead of spinning.
 * The jump goes to the test set's results or to the routine when the call
 * names one.
 */
export function RunInterruptedView({ run, id }: { run: "eval" | "routine"; id?: string }) {
  const t = useTranslations("sidekick");
  const href = id ? resourceHref({ type: run === "eval" ? "eval_set" : "routine", id }) : null;
  return (
    <div className="my-2 space-y-2 rounded-lg border border-border px-4 py-3 text-sm">
      <div className="flex items-center gap-2">
        <AlertTriangle aria-hidden="true" className="size-4 shrink-0 text-warning" />
        <p className="font-medium">{t("run.interrupted")}</p>
      </div>
      <p className="text-xs text-muted-foreground">{t(run === "eval" ? "run.interruptedEval" : "run.interruptedRoutine")}</p>
      {href && <JumpLink href={href} label={t(run === "eval" ? "op.openEvalRun" : "op.openRoutine")} />}
    </div>
  );
}
