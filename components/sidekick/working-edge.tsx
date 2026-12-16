"use client";

/**
 * WorkingEdge — wraps the Sidekick panel's content and shows that it works.
 *
 * While a turn runs (`activity` is "thinking" or a running tool) a slow glow
 * travels around the panel's inner edge and one status line says what the
 * Sidekick is doing. Waiting for the user's approval stops the edge and says
 * so; idle shows neither. The motion is CSS only (working-edge.module.css):
 * this component renders again only when `activity` changes, which the panel
 * derives with `turnActivity` from the chat controller.
 *
 * `data-working="true"` is on the wrapper only while working, and
 * `data-waiting="true"` only while an approval is pending.
 */

import { useTranslations } from "next-intl";
import type * as React from "react";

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

  return (
    <div
      data-slot="sidekick-working-edge"
      data-working={working ? "true" : undefined}
      data-waiting={waiting ? "true" : undefined}
      className={styles.root}
    >
      {children}
      {working ? <div data-edge aria-hidden="true" className={styles.edge} /> : null}
      <div role="status" data-status-line className={styles.status}>
        {line}
      </div>
    </div>
  );
}
