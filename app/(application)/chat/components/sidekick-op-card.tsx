"use client";

/**
 * The Sidekick's card for its eval and routine tools (test sets, test runs,
 * routines, their schedule, a run, the e-mail trigger). Replaces the generic
 * tool rendering for those parts inside the Sidekick panel only
 * (message-column.tsx routes them here when the chat shell says it is the
 * Sidekick surface). Built from the agent change card's parts:
 *
 *   input streaming          → "Preparing…"
 *   awaiting approval        → title, one plain-language line per setting,
 *                              the warnings, then Allow / Deny. Never "allow
 *                              for this chat": each of these calls spends
 *                              budget or lets an agent act unattended. Names
 *                              resolve through use-op-refs; the raw id shows
 *                              until then, and Allow does not wait for them,
 *                              except for the e-mail trigger's current
 *                              senders, which change what is approved
 *   approved / running       → the tool's working line ("Running the
 *                              tests…"); a run's progress (readOpProgress)
 *                              in its live view (sidekick-run-views.tsx)
 *   run left unfinished      → "interrupted" once its message stopped
 *                              streaming (Stop, network gone, a newer turn),
 *                              or when this page session never saw the call
 *                              before it ran (a reloaded session): no
 *                              endless spinner (isRunInterrupted)
 *   sidekick_changed         → what was saved and a jump button; announces
 *                              the change once (emitChanged), only for a
 *                              call this page saw run; a run's final result
 *                              announces its eval run or routine the same way
 *   sidekick_schedule        → the schedule, next run and time zone; a read
 *                              (no cron, no remove) never asks and renders
 *                              as one compact line
 *   run results              → the run views' final state and a jump button
 *   no access / error        → a localised lead line, the backend's text
 */

import type { ChatAddToolApproveResponseFunction, DynamicToolUIPart } from "ai";
import { useTranslations } from "next-intl";
import * as React from "react";

import { AlertTriangle, CheckCircle2, Clock, Pencil } from "@/components/icons";
import { RelativeTime } from "@/components/primitives/relative-time";
import { useSidekick } from "@/components/sidekick/sidekick-provider";
import { useOpRefs } from "@/components/sidekick/use-op-refs";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { isRunInterrupted, shouldEmitChange } from "@/lib/sidekick/change-tracking";
import { SIDEKICK_TOOL_NAMES } from "@/lib/sidekick/tool-names";
import { sidekickWorkingLabelKey } from "@/lib/sidekick/tool-labels";
import type { SidekickOpOutput } from "@/lib/sidekick/types";

import { ChangeRow, JumpButton, ResultBox, StatusLine } from "./sidekick-card-parts";
import { formatValue } from "./sidekick-card-lines";
import {
  describeOp,
  isScheduleRead,
  opInput,
  opRefIds,
  readOpOutput,
  readOpProgress,
  sidekickOpKind,
  type Translator,
} from "./sidekick-op-card-data";
import { EvalRunView, RoutineRunView, RunInterruptedView } from "./sidekick-run-views";

export interface SidekickOpCardProps {
  part: DynamicToolUIPart;
  addToolApprovalResponse: ChatAddToolApproveResponseFunction;
  /**
   * The part belongs to the message streaming now (sidekick-live-calls.ts).
   * Absent means not streaming: an unfinished run then shows as interrupted.
   */
  streaming?: boolean;
}

export function SidekickOpCard({ part, addToolApprovalResponse, streaming = false }: SidekickOpCardProps) {
  const t = useTranslations("sidekick");
  const tChat = useTranslations("chat");
  const { emitChanged } = useSidekick();

  const kind = sidekickOpKind(part);
  const input = opInput(part);
  const pending = part.state === "approval-requested";
  const ids = React.useMemo(() => (kind ? opRefIds(kind, part.input) : {}), [kind, part.input]);
  const names = useOpRefs({ ...ids, active: pending && !!kind });
  const output = React.useMemo(() => readOpOutput(part), [part]);
  const progress = React.useMemo(() => readOpProgress(part), [part]);
  const preliminary = part.state === "output-available" && (part as { preliminary?: boolean }).preliminary === true;

  // --- announce a finished change, or a run's result, once ---------------------
  const toolCallId = part.toolCallId ?? "";
  const changedResource =
    output?.type === "sidekick_changed" || output?.type === "sidekick_eval_results" || output?.type === "sidekick_routine_run"
      ? output.resource
      : null;
  // A progress value arrives as "output-available" too; to the tracking it is
  // still running, or the first one would end the call's live record.
  const trackedState = preliminary ? "output-preliminary" : part.state;
  React.useEffect(() => {
    if (shouldEmitChange(toolCallId, trackedState, !!changedResource) && changedResource) {
      emitChanged(changedResource);
    }
  }, [toolCallId, trackedState, changedResource, emitChanged]);

  // A run left unfinished that nothing will finish on this page (its stream
  // stopped, or it is stale from a reloaded session). Idempotent, so safe
  // during render.
  const isRun = kind === "evalRun" || kind === "routineRun";
  const runInterrupted = isRun && isRunInterrupted(toolCallId, part.state, preliminary, streaming);

  if (!kind) return null;
  const tr = t as unknown as Translator;
  const workingKey = sidekickWorkingLabelKey(SIDEKICK_TOOL_NAMES[kind]);
  const working = isScheduleRead(kind, input)
    ? t("working.tool", { label: t("op.readingSchedule") })
    : workingKey
      ? t("working.tool", { label: t(workingKey) })
      : t("working.otherTool");

  if (part.state === "input-streaming") {
    return <StatusLine icon="spinner" text={t("op.preparing")} />;
  }

  const approved = (part as { approval?: { approved?: boolean } }).approval?.approved;
  if (approved === false || part.state === "output-denied") {
    return <StatusLine icon="denied" text={t("op.denied")} />;
  }

  if (part.state === "output-error") {
    return <ResultBox tone="error" lead={t("op.errorLead")} text={part.errorText ?? ""} />;
  }

  if (runInterrupted) {
    const runId = kind === "evalRun" ? input.evalSetId : input.routineId;
    return (
      <RunInterruptedView
        run={kind === "evalRun" ? "eval" : "routine"}
        id={typeof runId === "string" && runId ? runId : progress?.type === "sidekick_eval_progress" ? progress.evalSetId : undefined}
      />
    );
  }

  if (part.state === "output-available") {
    // A preliminary output is a run's progress: still working.
    if (preliminary) {
      if (progress?.type === "sidekick_eval_progress") return <EvalRunView progress={progress} />;
      if (progress?.type === "sidekick_routine_progress") return <RoutineRunView progress={progress} />;
      return <StatusLine icon="spinner" text={working} />;
    }
    if (!output) {
      return <ResultBox tone="neutral" lead={t("op.unknownResult")} text={formatValue(part.output)} />;
    }
    return <OpResult output={output} />;
  }

  if (!pending) {
    return <StatusLine icon="spinner" text={working} />;
  }

  // --- awaiting approval ----------------------------------------------------------
  const approvalId = (part as { approval?: { id?: string } }).approval?.id;
  const { title, lines, warnings } = describeOp(kind, input, tr, names);
  // The trigger's current senders are what a call without senders approves:
  // Allow waits for them. A failed lookup does not block (the card says so).
  const allowWaits = kind === "routineEmailTrigger" && names.emailTrigger?.status === "loading";

  return (
    <Card className="mt-3 border-border bg-card">
      <CardHeader className="pb-3">
        <div className="flex items-start gap-2">
          <Pencil aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
          <div className="min-w-0 space-y-1">
            <CardTitle className="text-base font-medium">{title}</CardTitle>
            <p className="text-sm text-muted-foreground">{t("op.description")}</p>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {lines.length > 0 && (
          <dl className="divide-y divide-border rounded-md border border-border text-sm">
            {lines.map((line) => (
              <ChangeRow
                key={line.id}
                line={{ id: line.id, label: line.label, after: line.value, full: line.full, long: line.long }}
                loadingBefore={false}
              />
            ))}
          </dl>
        )}
        {warnings.length > 0 && (
          <ul className="space-y-1.5 rounded-md border border-warning/40 bg-warning/5 px-3 py-2">
            {warnings.map((warning) => (
              <li key={warning} className="flex items-start gap-2 text-sm">
                <AlertTriangle aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-warning" />
                <span>{warning}</span>
              </li>
            ))}
          </ul>
        )}
        {approvalId && (
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button
              className="h-11 sm:h-9 sm:flex-1"
              disabled={allowWaits}
              aria-busy={allowWaits || undefined}
              onClick={() => addToolApprovalResponse({ id: approvalId, approved: true })}
            >
              {t("op.allow")}
            </Button>
            <Button
              variant="outline"
              className="h-11 text-destructive hover:text-destructive sm:h-9 sm:flex-1"
              onClick={() => addToolApprovalResponse({ id: approvalId, approved: false })}
            >
              {tChat("approval.deny")}
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function OpResult({ output }: { output: SidekickOpOutput }) {
  const t = useTranslations("sidekick");

  switch (output.type) {
    case "sidekick_no_access":
      return <ResultBox tone="neutral" lead={t("op.noAccessLead")} text={output.result} />;
    case "sidekick_error":
      return <ResultBox tone="error" lead={t("op.errorLead")} text={output.result} />;
    case "sidekick_changed": {
      const name = output.resource.label || output.resource.id;
      return (
        <div className="my-2 space-y-3 rounded-lg border border-border bg-card p-4">
          <div className="flex items-start gap-3">
            <CheckCircle2 aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-success" />
            <div className="min-w-0 space-y-1">
              <p className="text-sm font-medium">
                {output.changed.length === 0
                  ? t("change.unchanged", { name })
                  : t(output.action === "created" ? "change.created" : "change.updated", { name })}
              </p>
              {output.result && <p className="whitespace-pre-wrap text-xs text-muted-foreground">{output.result}</p>}
            </div>
          </div>
          <JumpButton resource={output.resource} />
        </div>
      );
    }
    case "sidekick_schedule": {
      const name = output.resource.label || output.resource.id;
      const next = output.next ? new Date(output.next) : null;
      const details = (
        <dl className="space-y-0.5 text-xs text-muted-foreground">
          {output.schedule ? (
            <div className="flex flex-wrap gap-x-1.5">
              <dt className="sr-only">{t("op.schedule.schedule")}</dt>
              <dd>
                <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs text-foreground">{output.schedule}</code>
              </dd>
              {output.timezone && <dd>{t("op.schedule.inZone", { zone: output.timezone })}</dd>}
            </div>
          ) : (
            <div>
              <dt className="sr-only">{t("op.schedule.schedule")}</dt>
              <dd>{t("op.schedule.none")}</dd>
            </div>
          )}
          {next && !Number.isNaN(next.getTime()) && (
            <div className="flex gap-1.5">
              <dt>{t("op.schedule.next")}</dt>
              <dd>
                <RelativeTime date={next} />
              </dd>
            </div>
          )}
        </dl>
      );
      if (output.action === "read") {
        return (
          <div className="my-2 flex items-start gap-2 rounded-lg border border-border px-4 py-2.5 text-sm">
            <Clock aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
            <div className="min-w-0 space-y-1">
              <p className="font-medium">{t("op.schedule.readLead", { name })}</p>
              {details}
            </div>
          </div>
        );
      }
      return (
        <div className="my-2 space-y-3 rounded-lg border border-border bg-card p-4">
          <div className="flex items-start gap-3">
            <CheckCircle2 aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-success" />
            <div className="min-w-0 space-y-1">
              <p className="text-sm font-medium">
                {t(output.action === "removed" ? "op.schedule.removedLead" : "op.schedule.setLead", { name })}
              </p>
              {details}
            </div>
          </div>
          <JumpButton resource={output.resource} />
        </div>
      );
    }
    case "sidekick_eval_results":
      return <EvalRunView output={output} />;
    case "sidekick_routine_run":
      return <RoutineRunView output={output} />;
  }
}
