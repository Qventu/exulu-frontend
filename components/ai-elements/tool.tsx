"use client";

import type { ToolUIPart } from "ai";
import { useTranslations } from "next-intl";
import type { ComponentProps, ReactNode } from "react";

import {
  Check,
  ChevronDown,
  CircleSlash,
  Clock,
  Loader2,
  XCircle,
} from "@/components/icons";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { isDemoMode } from "@/lib/demo/flag";
import { TOOL_STATUS_LABELS } from "@/lib/demo/overlays";
import { cn } from "@/lib/utils";
import { ToolIcon } from "./tool-icon";

export const Tool = ({
  className,
  ...props
}: ComponentProps<typeof Collapsible>) => (
  <Collapsible
    className={cn(
      "not-prose my-1 w-full min-w-0 rounded-lg border bg-muted/25 text-foreground [container-type:inline-size] [contain-intrinsic-inline-size:48rem]",
      className,
    )}
    {...props}
  />
);

type ToolState = ToolUIPart["state"];

const statusIcons = {
  "input-streaming": Loader2,
  "input-available": Loader2,
  "approval-requested": Clock,
  "approval-responded": Check,
  "output-available": Check,
  "output-error": XCircle,
  "output-denied": CircleSlash,
};

function ToolStatus({
  state,
  errors = 0,
}: {
  state: ToolState;
  errors?: number;
}) {
  const t = useTranslations("chat");
  const Icon = statusIcons[state];
  const running = Icon === Loader2;
  const done = state === "output-available";
  const label = isDemoMode()
    ? TOOL_STATUS_LABELS[state]
    : t(`tool.status.${state}`);

  return (
    <span
      title={label}
      className={cn(
        "relative inline-flex shrink-0 items-center gap-1 text-xs",
        done && "text-success",
        state === "output-error" && "text-destructive",
        state === "output-denied" && "text-warning",
      )}
    >
      <Icon
        aria-hidden="true"
        weight={done ? "bold" : "regular"}
        className={cn("size-3.5", running && "motion-safe:animate-spin")}
      />
      {state === "output-error" && errors > 0 ? (
        <>
          <span className="[@container(max-width:360px)]:sr-only">
            {t("toolGroup.errors", { count: errors })}
          </span>
          <span
            aria-hidden="true"
            className="hidden [@container(max-width:360px)]:inline"
          >
            {label}
          </span>
        </>
      ) : (
        <span className={done ? "sr-only" : undefined}>{label}</span>
      )}
    </span>
  );
}

interface ToolHeaderProps {
  title: string;
  state: ToolState;
  name?: string;
  preview?: string | null;
  count?: number;
  errors?: number;
  sequence?: ReactNode;
  nested?: boolean;
  resultCount?: number;
}

export function ToolHeader({
  title,
  name,
  state,
  preview,
  count,
  errors,
  sequence,
  nested,
  resultCount,
}: ToolHeaderProps) {
  const t = useTranslations("chat");
  return (
    <div
      className={cn(
        "relative flex min-w-0 items-center gap-2 rounded-[inherit] px-3 text-sm transition-colors hover:bg-muted/70 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-inset has-[:focus-visible]:ring-ring",
        nested ? "min-h-10 py-1" : "min-h-12 py-2",
      )}
    >
      {/* The whole row is clickable. Keep the ordered list outside the button
          so assistive technology can navigate the individual steps. */}
      {sequence}
      <CollapsibleTrigger
        className={cn(
          "group/tool flex min-w-0 items-center gap-2 text-left outline-none before:absolute before:inset-0",
          sequence ? "ml-auto shrink-0" : "flex-1",
        )}
      >
        {name && <ToolIcon name={name} variant={nested ? "step" : "summary"} />}
        <span
          title={title}
          className={
            sequence
              ? "sr-only"
              : cn(
                  "relative truncate font-medium",
                  preview &&
                    "max-w-[45%] shrink-0 [@container(max-width:340px)]:max-w-[40%]",
                )
          }
        >
          {title}
        </span>
        {preview && (
          <span
            className="relative min-w-0 flex-1 truncate text-xs text-muted-foreground"
            title={preview}
          >
            <span aria-hidden="true"> · </span>
            {preview}
          </span>
        )}
        <span className="ml-auto flex shrink-0 items-center gap-2 text-xs tabular-nums text-muted-foreground">
          {count !== undefined && (
            <span
              className={
                state !== "output-available"
                  ? "[@container(max-width:420px)]:sr-only"
                  : "[@container(max-width:285px)]:sr-only"
              }
            >
              {t("toolGroup.callCount", { count })}
            </span>
          )}
          {resultCount !== undefined && (
            <span
              className={
                preview ? "[@container(max-width:400px)]:sr-only" : undefined
              }
            >
              {t("tool.results", { count: resultCount })}
            </span>
          )}
          <ToolStatus state={state} errors={errors} />
          <ChevronDown
            aria-hidden="true"
            className="size-3.5 motion-safe:transition-transform group-data-[state=open]/tool:rotate-180"
          />
        </span>
      </CollapsibleTrigger>
    </div>
  );
}

export const ToolContent = ({
  className,
  ...props
}: ComponentProps<typeof CollapsibleContent>) => (
  <CollapsibleContent
    className={cn(
      "min-w-0 motion-safe:data-[state=open]:animate-in motion-safe:data-[state=open]:fade-in-0 motion-safe:data-[state=open]:slide-in-from-top-1",
      className,
    )}
    {...props}
  />
);
