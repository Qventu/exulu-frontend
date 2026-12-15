"use client";

import { Layers, MessageSquareText, X } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { createPortal } from "react-dom";

import { LG_QUERY, useMediaQuery } from "@/components/primitives/side-panel";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

// Choices close the non-modal popover through its own keyboard/click path.
export { Close as EdgeChoice } from "@radix-ui/react-popover";

interface EdgeHandleProps {
  edge?: HTMLElement | null;
  panel: "artifact" | "chat";
  label: string;
  hint: string;
  count: number;
  active?: boolean;
  onReveal?: () => void;
  /** A single linked agent can open immediately without choosing from a list. */
  onActivate?: () => void;
  children: React.ReactNode;
}

/** Hover is transient. Clicking the handle keeps the list open for browsing,
 * and a keyboard or touch user can open it without ever hovering. */
export const EdgeHandle = React.forwardRef<HTMLButtonElement, EdgeHandleProps>(
  function EdgeHandle({ edge, panel, label, hint, count, active, onReveal, onActivate, children }, ref) {
    const t = useTranslations();
    const desktop = useMediaQuery(LG_QUERY);
    const [mode, setMode] = React.useState<"peek" | "browse" | null>(null);
    const timer = React.useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
    const restoreFocus = React.useRef(false);
    const body = React.useRef<HTMLDivElement>(null);
    const description = React.useId();
    // A linked desktop tool lives beside the scrollable surface. The same
    // trigger stays in the header for sheets and the empty setup state.
    const onEdge = desktop && count > 0;
    const chat = panel === "chat";
    const Icon = chat ? MessageSquareText : Layers;
    const caption = chat ? t("navigation.chat") : t("artifacts.chatArtifacts");

    const cancelTimer = () => clearTimeout(timer.current);
    React.useEffect(() => cancelTimer, []);
    const reveal = (next: "peek" | "browse") => {
      cancelTimer();
      restoreFocus.current = false;
      if (!mode) onReveal?.();
      setMode(next);
    };
    const close = () => {
      cancelTimer();
      setMode(null);
    };
    const leave = () => {
      cancelTimer();
      if (mode === "peek") timer.current = setTimeout(close, 200);
    };

    const trigger = (
      <PopoverTrigger asChild>
        <button
          ref={ref}
          type="button"
          data-testid={chat ? "agent-cta" : undefined}
          aria-label={label}
          aria-describedby={onEdge ? description : undefined}
          {...(onActivate ? { "aria-expanded": !!active, "aria-haspopup": undefined, "aria-controls": undefined } : {})}
          className={cn(
            "group/edge relative inline-flex shrink-0 items-center justify-center font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
            onEdge
              ? "w-10 flex-col gap-3 rounded-l-2xl bg-primary bg-gradient-to-b from-white/15 via-transparent to-black/10 py-4 text-primary-foreground shadow-[-3px_4px_18px_-4px_hsl(var(--primary)/0.38)] ring-1 ring-inset ring-white/20 motion-safe:transition-shadow hover:shadow-[-4px_5px_22px_-4px_hsl(var(--primary)/0.5)]"
              : "h-11 min-w-11 gap-1.5 rounded-lg px-2 text-xs hover:bg-accent sm:h-8",
            !onEdge && count > 0 && "bg-primary/10 text-primary",
          )}
          onPointerEnter={(event) => {
            cancelTimer();
            if (onEdge && event.pointerType === "mouse" && !mode && !event.buttons) {
              timer.current = setTimeout(() => reveal("peek"), 60);
            }
          }}
          onPointerLeave={leave}
          onClick={(event) => {
            cancelTimer();
            if (onActivate) {
              event.preventDefault();
              close();
              onActivate();
            } else if (mode === "peek") {
              // A click after hovering pins the preview, instead of closing it.
              event.preventDefault();
              reveal("browse");
              body.current?.querySelector<HTMLElement>("input,button,a")?.focus({ preventScroll: true });
            }
          }}
        >
          {/* Bridge the popover offset, even when crossing it slowly. */}
          {onEdge && mode === "peek" && <span aria-hidden="true" className="absolute inset-y-0 -left-2.5 w-2.5" />}
          {onEdge ? (
            <span aria-hidden="true" className="relative grid size-6 place-items-center">
              <span className="absolute -left-0.5 top-0 h-5 w-4 -rotate-12 rounded-[4px] border border-white/60 bg-white/40 motion-safe:transition-transform motion-safe:group-hover/edge:-translate-x-0.5 motion-safe:group-hover/edge:-rotate-[22deg]" />
              <span className="relative ml-1 mt-1 grid size-5 rotate-6 place-items-center rounded-[5px] bg-white text-primary shadow-sm motion-safe:transition-transform motion-safe:group-hover/edge:rotate-12">
                <Icon className="size-3.5 !stroke-2" />
              </span>
            </span>
          ) : <Icon aria-hidden="true" className="size-4 !stroke-[1.75]" />}
          <span className={onEdge ? "text-[13px] font-semibold tracking-wide [writing-mode:vertical-rl]" : chat ? "" : "hidden sm:inline"}>
            {caption}
          </span>
          {count > 0 && (!chat || count > 1) && (
            <span className={cn("rounded-full px-1.5 text-[11px] font-semibold leading-5 tabular-nums", onEdge ? "bg-white/20" : "bg-primary/10")}>{count}</span>
          )}
          {onEdge && <span id={description} className="sr-only">{hint}</span>}
        </button>
      </PopoverTrigger>
    );

    return (
      <Popover open={!!mode} onOpenChange={(open) => open ? reveal("browse") : close()}>
        {onEdge && edge ? createPortal(
          <>
            {/* Moving directly into an embedded app can skip pointerleave
                in the parent document. Catch that crossing once, then
                immediately give the frame back its pointer events. */}
            {chat && mode === "peek" && (
              <span aria-hidden="true" className="absolute inset-y-0 right-full w-screen" onPointerEnter={close} />
            )}
            {trigger}
          </>,
          edge,
        ) : trigger}
        <PopoverContent
          ref={body}
          side={onEdge ? "left" : "bottom"}
          align={onEdge ? "center" : "end"}
          sideOffset={onEdge ? 10 : 6}
          collisionPadding={10}
          aria-label={label}
          data-edge-preview=""
          className={cn(
            "flex max-h-[min(42rem,calc(100dvh-2rem),var(--radix-popover-content-available-height))] w-[min(19rem,calc(100vw-1.5rem))] flex-col overflow-hidden rounded-2xl border bg-popover p-0 shadow-xl motion-reduce:!animate-none",
            // Slide at the final size. Zooming the entire surface also scales
            // the embedded documents and text on every frame.
            onEdge && [
              "data-[state=open]:!zoom-in-100 data-[side=left]:!slide-in-from-right-3 data-[state=open]:[animation-duration:170ms] data-[state=open]:[animation-timing-function:cubic-bezier(0.2,0.8,0.2,1)]",
              "data-[state=closed]:!zoom-out-100 data-[side=left]:slide-out-to-right-2 data-[state=closed]:duration-100",
            ],
          )}
          onPointerEnter={cancelTimer}
          onPointerLeave={leave}
          onFocusCapture={() => {
            if (mode === "peek") reveal("browse");
          }}
          onOpenAutoFocus={(event) => {
            if (mode === "peek") event.preventDefault();
          }}
          onEscapeKeyDown={() => { restoreFocus.current = mode === "browse"; }}
          onCloseAutoFocus={(event) => {
            // Moving away from a hover must leave the composer alone.
            // Selecting a card transfers focus to the new side panel.
            if (!restoreFocus.current) event.preventDefault();
          }}
        >
          {children}
          <button
            type="button"
            aria-label={t("common.close")}
            onClick={() => {
              restoreFocus.current = mode === "browse";
              close();
            }}
            className="absolute right-1 top-1 grid size-11 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring lg:right-2 lg:top-2 lg:size-8"
          >
            <X className="size-4 !stroke-[1.75]" aria-hidden="true" />
          </button>
        </PopoverContent>
      </Popover>
    );
  },
);
