"use client";

/**
 * WorkingEdge — wraps the Sidekick panel's content and shows that it works.
 *
 * While a turn runs (`activity` is "thinking" or a running tool) a glow
 * travels around the edge of the whole panel, its header included, and one
 * status line says what the Sidekick is doing. The glow is drawn on the panel
 * element itself (a portal into the nearest side panel or sheet), because this
 * wrapper only spans the area below the panel's header; outside a panel it
 * falls back to this wrapper's own edge. Waiting for the user's approval stops the edge and says
 * so; idle shows neither. The motion is CSS only (working-edge.module.css):
 * this component renders again only when `activity` changes, which the panel
 * derives with `turnActivity` from the chat controller.
 *
 * `data-working="true"` is on the wrapper only while working, and
 * `data-waiting="true"` only while an approval is pending.
 */

import { useTranslations } from "next-intl";
import * as React from "react";
import { createPortal } from "react-dom";

import type { TurnActivity } from "@/app/(application)/chat/use-turn-progress";
import { sidekickWorkingLabelKey } from "@/lib/sidekick/tool-labels";

import styles from "./working-edge.module.css";

export function WorkingEdge({
  activity,
  children,
}: {
  activity: TurnActivity;
  children: React.ReactNode;
}) {
  const t = useTranslations("sidekick");
  const working = activity === "thinking" || activity.startsWith("tool:");
  const waiting = activity === "waiting-for-approval";

  let line = "";
  if (activity === "thinking") line = t("working.thinking");
  else if (waiting) line = t("working.approval");
  else if (activity.startsWith("tool:")) {
    const key = sidekickWorkingLabelKey(activity.slice("tool:".length));
    line = key
      ? t("working.tool", { label: t(key) })
      : t("working.otherTool");
  }

  // The panel this sits in: the docked side panel (an aside) or, on small screens, the sheet (a dialog).
  const rootRef = React.useRef<HTMLDivElement>(null);
  const [frame, setFrame] = React.useState<HTMLElement | null>(null);
  React.useEffect(() => {
    setFrame(rootRef.current?.closest<HTMLElement>('[role="complementary"], [role="dialog"]') ?? null);
  }, []);

  const edge = working ? (
    <div data-edge aria-hidden="true" className={styles.edge}>
      <span className={styles.bloom} />
    </div>
  ) : null;

  return (
    <div
      ref={rootRef}
      data-slot="sidekick-working-edge"
      data-working={working ? "true" : undefined}
      data-waiting={waiting ? "true" : undefined}
      className={styles.root}
    >
      {children}
      {edge && frame ? createPortal(edge, frame) : edge}
      <div role="status" data-status-line className={styles.status}>
        {line}
      </div>
    </div>
  );
}
