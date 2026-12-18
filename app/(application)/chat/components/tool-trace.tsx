"use client";

import type { DynamicToolUIPart } from "ai";
import { useTranslations } from "next-intl";

import { Tool, ToolContent, ToolHeader } from "@/components/ai-elements/tool";
import { ToolIcon } from "@/components/ai-elements/tool-icon";
import { ArrowRight, XCircle } from "@/components/icons";
import { cn } from "@/lib/utils";

import { displayToolName, ToolCallResult } from "./tool-call-result";
import { summarizeToolTrace, type ToolTraceStep } from "./tool-trace-data";

function ToolSequence({ steps }: { steps: ToolTraceStep[] }) {
  const t = useTranslations("chat");
  const tSidekick = useTranslations("sidekick") as (key: string) => string;
  const multiple = steps.length > 1;
  const compact =
    steps.length > 2
      ? "[@container(max-width:540px)]:sr-only"
      : "[@container(max-width:450px)]:sr-only";
  // For a long route keep the first and most recent tools, with the
  // number of calls between them. The full list is always available below.
  const visible =
    steps.length <= 3
      ? steps
      : [
          steps[0],
          {
            omitted: steps
              .slice(1, -1)
              .reduce((sum, item) => sum + item.count, 0),
          },
          steps[steps.length - 1],
        ];
  return (
    <ol
      aria-label={t("toolTrace.sequence")}
      className="flex min-w-0 items-center"
    >
      {visible.map((step, index) => (
        <li
          key={index}
          className={cn(
            "flex min-w-0 max-w-full items-center gap-1.5 [@container(max-width:340px)]:gap-1",
            "omitted" in step && "shrink-0",
          )}
        >
          {index > 0 && (
            <ArrowRight
              aria-hidden="true"
              className="ml-1.5 size-3.5 shrink-0 text-muted-foreground/60 [@container(max-width:340px)]:ml-1 [@container(max-width:340px)]:size-3"
            />
          )}
          {"omitted" in step ? (
            <span className="text-xs text-muted-foreground">
              {t("tool.more", { count: step.omitted })}
            </span>
          ) : (
            <>
              <ToolIcon name={step.raw} />
              <span
                className={cn(
                  "truncate font-medium",
                  multiple && compact,
                  step.state === "input-available" &&
                    "motion-safe:animate-pulse",
                )}
              >
                {displayToolName(step.name, step.raw, tSidekick)}
              </span>
              {step.count > 1 && multiple && (
                <span className="shrink-0 text-xs tabular-nums text-muted-foreground [@container(max-width:265px)]:sr-only">{` ×${step.count}`}</span>
              )}
              {multiple &&
                (step.state === "output-error" ||
                  step.state === "output-denied") && (
                  <XCircle
                    aria-hidden="true"
                    className="size-3.5 shrink-0 text-destructive [@container(max-width:540px)]:hidden"
                  />
                )}
            </>
          )}
        </li>
      ))}
    </ol>
  );
}

export interface ToolTraceProps {
  parts: DynamicToolUIPart[];
}

/** Parallel batches and sequential runs share a single, ordered activity list. */
export function ToolTrace({ parts }: ToolTraceProps) {
  const t = useTranslations("chat");
  const summary = summarizeToolTrace(parts);

  return (
    <Tool data-demo-id="chat-tool-trace">
      <ToolHeader
        title={t("toolTrace.title")}
        state={summary.state}
        count={parts.length}
        errors={summary.errorCount}
        sequence={<ToolSequence steps={summary.sequence} />}
      />
      <ToolContent className="relative rounded-b-[inherit] border-t bg-background py-1 before:absolute before:bottom-6 before:left-6 before:top-6 before:w-px before:bg-border">
        {parts.map((part, index) => (
          <ToolCallResult key={part.toolCallId ?? index} part={part} nested />
        ))}
      </ToolContent>
    </Tool>
  );
}
