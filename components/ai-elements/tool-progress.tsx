"use client";

/**
 * Progress bar under a running tool card, for tools that yield generic
 * progress (see components/tool-progress.ts). Determinate with done/total,
 * indeterminate without.
 */

import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";
import type { ToolProgressState } from "@/components/tool-progress";

export interface ToolProgressBarProps {
  progress: ToolProgressState;
  /** Accessible name when the tool sent no label: the tool's title. */
  title: string;
  className?: string;
}

export const ToolProgressBar = ({ progress, title, className }: ToolProgressBarProps) => {
  const { label, done, total } = progress;
  const determinate = done !== null && total !== null;
  const percent = determinate ? Math.round((done / total) * 100) : 0;
  const name = label ?? title;
  return (
    <div className={cn("mt-2 px-1 text-xs text-muted-foreground", className)} data-testid="tool-progress">
      {determinate ? (
        <Progress
          value={percent}
          className="h-1.5"
          aria-label={name}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
          aria-valuetext={`${done} / ${total}`}
        />
      ) : (
        <div role="progressbar" aria-label={name} className="h-1.5 w-full overflow-hidden rounded-full bg-secondary">
          <div className="h-full w-1/3 rounded-full bg-primary motion-safe:animate-pulse" />
        </div>
      )}
      {label || determinate ? (
        <div className="mt-1.5 flex items-center justify-between gap-2">
          <span className="truncate" title={label ?? undefined}>{label ?? ""}</span>
          {determinate ? <span className="shrink-0 tabular-nums">{`${done} / ${total}`}</span> : null}
        </div>
      ) : null}
    </div>
  );
};
