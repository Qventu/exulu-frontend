"use client";

/**
 * Building blocks shared by the Sidekick's cards (sidekick-change-card.tsx
 * for agents, sidekick-op-card.tsx for evals and routines): the row of a
 * line list, a text block, the one-line status and the result box with a
 * localised lead line above the backend's own text, and the jump button to
 * the page of what a tool saved or ran.
 */

import { useTranslations } from "next-intl";
import Link from "next/link";
import * as React from "react";

import { ExternalLink, Loader2, XCircle } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { resourceHref } from "@/lib/sidekick/resource-href";
import type { SidekickResource } from "@/lib/sidekick/types";
import { cn } from "@/lib/utils";

import type { ChangeLine } from "./sidekick-change-card-data";

export function ChangeRow({ line, loadingBefore }: { line: ChangeLine; loadingBefore: boolean }) {
  const t = useTranslations("sidekick");
  if (line.long) {
    return (
      <div className="space-y-1.5 px-3 py-2">
        <dt className="font-medium">{line.label}</dt>
        <dd className="space-y-1.5">
          {line.before !== undefined ? (
            <TextBlock caption={t("change.before")} text={line.before || t("change.empty")} muted />
          ) : loadingBefore ? (
            <p className="text-xs text-muted-foreground">{t("change.loadingCurrent")}</p>
          ) : null}
          <TextBlock caption={line.before !== undefined ? t("change.after") : undefined} text={line.after || t("change.empty")} />
        </dd>
      </div>
    );
  }
  const showBefore = line.before !== undefined && line.before !== line.after;
  return (
    <div className="flex flex-col gap-0.5 px-3 py-2 sm:flex-row sm:gap-3">
      <dt className="shrink-0 font-medium sm:w-40">{line.label}</dt>
      <dd className="min-w-0 break-words text-muted-foreground">
        {showBefore && (
          <>
            <span className="sr-only">{t("change.was")} </span>
            <span className="line-through">{line.before}</span>
            <span aria-hidden="true"> → </span>
            <span className="sr-only">, {t("change.now")} </span>
          </>
        )}
        <span className="text-foreground">{line.after}</span>
        {line.full !== undefined && (
          <details className="mt-1">
            <summary className="cursor-pointer text-xs">{t("change.showAll")}</summary>
            <pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap break-all rounded-md border border-border bg-muted/40 px-2 py-1.5 text-xs">
              {line.full}
            </pre>
          </details>
        )}
      </dd>
    </div>
  );
}

export function TextBlock({ caption, text, muted }: { caption?: string; text: string; muted?: boolean }) {
  return (
    <div>
      {caption && <p className="text-xs text-muted-foreground">{caption}</p>}
      <p
        className={cn(
          "max-h-40 overflow-y-auto whitespace-pre-wrap break-words rounded-md border border-border px-2 py-1.5 text-xs",
          muted ? "bg-muted/40 text-muted-foreground" : "bg-background",
        )}
      >
        {text}
      </p>
    </div>
  );
}

export function StatusLine({ icon, text }: { icon: "spinner" | "denied"; text: string }) {
  return (
    <div role="status" className="my-2 flex items-center gap-2 rounded-lg border border-border px-4 py-3 text-sm text-muted-foreground">
      {icon === "spinner" ? (
        <Loader2 aria-hidden="true" className="size-4 animate-spin" />
      ) : (
        <XCircle aria-hidden="true" className="size-4 text-destructive" />
      )}
      {text}
    </div>
  );
}

/** A localised lead line; the backend's own text (written for the model) below it. */
export function ResultBox({
  tone,
  lead,
  text,
  children,
}: {
  tone: "error" | "neutral";
  lead: string;
  text: string;
  children?: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        "my-2 space-y-2 rounded-lg border px-4 py-3 text-sm",
        tone === "error" ? "border-destructive/40" : "border-border",
      )}
    >
      <p className="font-medium">{lead}</p>
      {text && <p className="whitespace-pre-wrap break-words text-xs text-muted-foreground">{text}</p>}
      {children}
    </div>
  );
}

// A resource without an entry has no page to open (the Sidekick's settings).
const OPEN_KEYS: Partial<Record<SidekickResource["type"], string>> = {
  agent: "change.openAgent",
  eval_set: "op.openEvalSet",
  eval_run: "op.openEvalRun",
  routine: "op.openRoutine",
  skill: "op.openSkill",
};

/** A link styled as a small outline button, opening a page of the app. */
export function JumpLink({ href, label }: { href: string; label: string }) {
  return (
    <Button asChild type="button" variant="outline" size="sm">
      <Link href={href}>
        <ExternalLink aria-hidden="true" className="mr-2 size-4" />
        {label}
      </Link>
    </Button>
  );
}

/** The jump button to a resource's page; nothing when it has none. */
export function JumpButton({ resource }: { resource: SidekickResource }) {
  const t = useTranslations("sidekick");
  const href = resourceHref(resource);
  const key = OPEN_KEYS[resource.type];
  if (!href || !key) return null;
  return <JumpLink href={href} label={t(key)} />;
}
