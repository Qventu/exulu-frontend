"use client";

import { ChevronDown, LayoutGrid, MessageSquare } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";

import { LG_QUERY, useMediaQuery } from "@/components/primitives/side-panel";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type Destination = "artifact" | "chat";

/** The existing surface stays on the left. The highlighted pane is what opens. */
function SplitPreview({ panel }: { panel: Destination }) {
  const Left = panel === "artifact" ? MessageSquare : LayoutGrid;
  const Right = panel === "artifact" ? LayoutGrid : MessageSquare;
  return (
    <span aria-hidden="true" className="relative flex h-6 w-10 shrink-0 items-center rounded-[5px] border border-primary/40 bg-background pl-1 text-primary">
      <Left className={cn(
        "size-3 !stroke-2 motion-safe:transition-transform motion-safe:duration-200",
        "motion-safe:group-hover:-translate-x-0.5 motion-safe:group-focus-visible:-translate-x-0.5",
      )} />
      <span className={cn(
        "absolute -inset-y-px -right-px flex w-[18px] items-center justify-center rounded-l-[2px] rounded-r-[5px] bg-primary text-primary-foreground",
        "motion-safe:transition-[width] motion-safe:duration-200 motion-safe:group-hover:w-[22px] motion-safe:group-focus-visible:w-[22px]",
      )}>
        <Right className="size-3 !stroke-2" />
      </span>
    </span>
  );
}

interface SideBySideButtonProps extends React.ComponentPropsWithoutRef<"button"> {
  panel: Destination;
  label: string;
  hint: string;
  count?: number;
  picker?: boolean;
  active?: boolean;
}

export const SideBySideButton = React.forwardRef<HTMLButtonElement, SideBySideButtonProps>(
  function SideBySideButton({ panel, label, hint, count, picker, active, className, ...props }, ref) {
    // At the same breakpoint as SidePanel, switch to a single destination
    // icon. A sheet covers the current screen and has no second pane.
    const docked = useMediaQuery(LG_QUERY);
    const navigation = useTranslations("navigation");
    const Icon = panel === "artifact" ? LayoutGrid : MessageSquare;
    const hintId = React.useId();

    return (
      <Button
        ref={ref}
        type="button"
        variant="outline"
        size="sm"
        aria-label={label}
        aria-describedby={docked ? hintId : undefined}
        title={label}
        className={cn(
          "group h-10 shrink-0 gap-2 rounded-lg border-primary/20 bg-primary/5 px-2 text-foreground hover:border-primary/40 hover:bg-primary/10 hover:text-foreground",
          "data-[state=open]:border-primary/40 data-[state=open]:bg-primary/10 max-sm:h-11 max-sm:min-w-11 max-sm:gap-1",
          active && "border-primary/40 bg-primary/10",
          className,
        )}
        {...props}
      >
        {docked ? <SplitPreview panel={panel} /> : <Icon aria-hidden="true" className="size-4 !stroke-[1.75] text-primary" />}
        <span className="flex min-w-0 flex-col items-start">
          <span className="flex items-center gap-1.5 text-xs font-semibold leading-4">
            <span className={cn(
              "hidden max-w-48 truncate sm:inline",
              panel === "artifact" && "[@container(max-width:440px)]:hidden",
            )}>
              {label}
            </span>
            {panel === "chat" && <span className="sm:hidden">{navigation("chat")}</span>}
            {count !== undefined && (
              <span className="rounded-full bg-primary/10 px-1.5 text-[11px] tabular-nums text-primary dark:text-foreground">
                {count}
              </span>
            )}
          </span>
          {docked && (
            <span id={hintId} className={cn(
              "max-w-36 truncate text-[11px] font-normal leading-[14px] text-muted-foreground",
              panel === "artifact" && "[@container(max-width:440px)]:sr-only",
            )}>
              {hint}
            </span>
          )}
        </span>
        {picker && <ChevronDown aria-hidden="true" className="hidden size-3.5 !stroke-[1.75] text-muted-foreground sm:block" />}
      </Button>
    );
  },
);
