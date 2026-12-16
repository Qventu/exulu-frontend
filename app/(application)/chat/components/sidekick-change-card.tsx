"use client";

/**
 * The Sidekick's change card. Replaces the generic approval card for
 * tool-sidekick_agent_create / tool-sidekick_agent_update parts, inside the
 * Sidekick panel only (message-column.tsx routes them here when the chat
 * shell says it is the Sidekick surface):
 *
 *   input streaming          → "Preparing a change…"
 *   awaiting approval        → one plain-language line per changed setting
 *                              (before and after for an update), then
 *                              Allow once / Allow for this chat / Deny.
 *                              "Allow for this chat" stores the tool key and
 *                              the agent-scoped key the backend checks, and
 *                              is not offered on create or when access or
 *                              guest access changes (the backend asks again
 *                              then anyway). With unsaved edits to the
 *                              target on screen, Allow waits and the card
 *                              offers that screen's own Save and Discard.
 *   approved / running       → "Applying the change…"
 *   sidekick_changed         → what changed, "Open agent"; announces the
 *                              change once (emitChanged) so an open editor
 *                              reloads — only for a call this page saw run,
 *                              never for one loaded from history.
 *   other outputs            → the tool's result text.
 */

import type { ChatAddToolApproveResponseFunction, DynamicToolUIPart } from "ai";
import { useTranslations } from "next-intl";
import Link from "next/link";
import * as React from "react";

import { CheckCircle2, ExternalLink, Loader2, Pencil, ShieldAlert, XCircle } from "@/components/icons";
import { useSidekick } from "@/components/sidekick/sidekick-provider";
import { useAgentChangeRefs } from "@/components/sidekick/use-agent-change-refs";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { sidekickUpdateApprovalKeys } from "@/lib/sidekick/approval-keys";
import { shouldEmitChange } from "@/lib/sidekick/change-tracking";
import { resourceHref } from "@/lib/sidekick/resource-href";
import { cn } from "@/lib/utils";

import {
  changedLabels,
  describeChanges,
  offersAllowForChat,
  readChangeOutput,
  readChangeRequest,
  touchesAccess,
  type AgentBefore,
  type ChangeLine,
  type Tr,
} from "./sidekick-change-card-data";

export interface SidekickChangeCardProps {
  part: DynamicToolUIPart;
  addToolApprovalResponse: ChatAddToolApproveResponseFunction;
  /** The controller's approveToolForChat: stores one pre-approval key. */
  onApproveForChat: (toolId: string) => void;
}

const RUNNING = new Set(["input-available", "approval-responded"]);

export function SidekickChangeCard({ part, addToolApprovalResponse, onApproveForChat }: SidekickChangeCardProps) {
  const t = useTranslations("sidekick");
  const tChat = useTranslations("chat");
  const tAgents = useTranslations("agents");
  const { dirty, getDirtyActions, emitChanged } = useSidekick();

  const request = React.useMemo(() => readChangeRequest(part), [part]);
  const output = React.useMemo(
    () => (part.state === "output-available" ? readChangeOutput(part.output) : null),
    [part.state, part.output],
  );
  const pending = part.state === "approval-requested";

  const refs = useAgentChangeRefs({
    agentId: request?.agentId ?? "",
    changes: request?.changes ?? {},
    active: pending && !!request,
  });

  // --- announce a finished change once -----------------------------------------
  const toolCallId = part.toolCallId ?? "";
  const changedResource = output?.type === "sidekick_changed" ? output.resource : null;
  React.useEffect(() => {
    if (shouldEmitChange(toolCallId, part.state, !!changedResource) && changedResource) {
      emitChanged(changedResource);
    }
  }, [toolCallId, part.state, changedResource, emitChanged]);

  if (!request) return null;

  const approved = (part as { approval?: { approved?: boolean } }).approval?.approved;
  // An update is named by the agent as it is now, never by the name the
  // change proposes (a rename would title the card with the new name);
  // "this agent" until the current one has loaded.
  const name =
    request.kind === "update"
      ? (refs.before?.name as string | undefined) || t("change.thisAgent")
      : (typeof request.changes.name === "string" && request.changes.name) || t("change.newAgent");

  if (part.state === "input-streaming") {
    return <StatusLine icon="spinner" text={t("change.preparing")} />;
  }

  if (approved === false || part.state === "output-denied") {
    return <StatusLine icon="denied" text={t("change.denied")} />;
  }

  if (part.state === "output-error") {
    return <ResultBox tone="error" text={t("change.failed", { message: part.errorText ?? "" })} />;
  }

  if (part.state === "output-available") {
    if (!output) return <StatusLine icon="spinner" text={t("change.applying")} />;
    if (output.type !== "sidekick_changed") {
      return <ResultBox tone={output.type === "sidekick_error" ? "error" : "neutral"} text={output.result} />;
    }
    const href = resourceHref(output.resource);
    const label = output.resource.label || name;
    return (
      <div className="my-2 space-y-3 rounded-lg border border-border bg-card p-4">
        <div className="flex items-start gap-3">
          <CheckCircle2 aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-success" />
          <div className="min-w-0 space-y-1">
            <p className="text-sm font-medium">
              {output.changed.length === 0
                ? t("change.unchanged", { name: label })
                : t(output.action === "created" ? "change.created" : "change.updated", { name: label })}
            </p>
            {output.changed.length > 0 && (
              <p className="text-sm text-muted-foreground">
                {t("change.changedList", { list: changedLabels(output.changed, tAgents as unknown as Tr).join(", ") })}
              </p>
            )}
          </div>
        </div>
        {href && (
          <Button asChild type="button" variant="outline" size="sm">
            <Link href={href}>
              <ExternalLink aria-hidden="true" className="mr-2 size-4" />
              {t("change.openAgent")}
            </Link>
          </Button>
        )}
      </div>
    );
  }

  if (RUNNING.has(part.state) || !pending) {
    return <StatusLine icon="spinner" text={t("change.applying")} />;
  }

  // --- awaiting approval ----------------------------------------------------------
  const approvalId = (part as { approval?: { id?: string } }).approval?.id;
  const lines = describeChanges(
    request.changes,
    { agents: tAgents as unknown as Tr, sidekick: t as unknown as Tr },
    request.kind === "update" ? (refs.before as AgentBefore | null) : null,
    refs.names,
  );
  const target = request.kind === "update" && request.agentId ? { type: "agent", id: request.agentId } : null;
  const targetDirty = !!target && dirty.some((d) => d.type === target.type && d.id === target.id);
  const dirtyActions = targetDirty && target ? getDirtyActions(target) : null;
  const forChat = offersAllowForChat(request);

  const allow = (wholeChat: boolean) => {
    if (!approvalId || targetDirty) return;
    if (wholeChat) for (const key of sidekickUpdateApprovalKeys(request.agentId)) onApproveForChat(key);
    addToolApprovalResponse({ id: approvalId, approved: true });
  };

  return (
    <Card className="mt-3 border-border bg-card">
      <CardHeader className="pb-3">
        <div className="flex items-start gap-2">
          <Pencil aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
          <div className="min-w-0 space-y-1">
            <CardTitle className="text-base font-medium">
              {t(request.kind === "create" ? "change.createTitle" : "change.updateTitle", { name })}
            </CardTitle>
            <p className="text-sm text-muted-foreground">{t("change.description")}</p>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {lines.length > 0 && (
          <dl className="divide-y divide-border rounded-md border border-border text-sm">
            {lines.map((line) => (
              <ChangeRow key={line.id} line={line} loadingBefore={request.kind === "update" && refs.loading} />
            ))}
          </dl>
        )}
        {touchesAccess(request.changes) && request.kind === "update" && (
          <p className="text-xs text-muted-foreground">{t("change.accessHint")}</p>
        )}
        {targetDirty && (
          <div role="status" className="space-y-2 rounded-md border border-warning/40 bg-warning/5 px-3 py-2">
            <div className="flex items-start gap-2">
              <ShieldAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-warning" />
              <div className="min-w-0">
                <p className="text-sm font-medium">{t("change.unsavedTitle")}</p>
                <p className="text-xs text-muted-foreground">{t("change.unsavedDescription")}</p>
              </div>
            </div>
            {(dirtyActions?.save || dirtyActions?.discard) && (
              <div className="flex gap-2">
                {dirtyActions.save && (
                  <Button type="button" size="sm" onClick={() => void dirtyActions.save?.()}>
                    {t("change.save")}
                  </Button>
                )}
                {dirtyActions.discard && (
                  <Button type="button" size="sm" variant="outline" onClick={() => dirtyActions.discard?.()}>
                    {t("change.discard")}
                  </Button>
                )}
              </div>
            )}
          </div>
        )}
        {approvalId && (
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button className="h-11 sm:h-9 sm:flex-1" disabled={targetDirty} onClick={() => allow(false)}>
              {tChat("approval.allowOnce")}
            </Button>
            {forChat && (
              <Button variant="outline" className="h-11 sm:h-9 sm:flex-1" disabled={targetDirty} onClick={() => allow(true)}>
                {tChat("approval.allowForChat")}
              </Button>
            )}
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

function ChangeRow({ line, loadingBefore }: { line: ChangeLine; loadingBefore: boolean }) {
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
            <span className="line-through">{line.before}</span>
            <span aria-hidden="true"> → </span>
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

function TextBlock({ caption, text, muted }: { caption?: string; text: string; muted?: boolean }) {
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

function StatusLine({ icon, text }: { icon: "spinner" | "denied"; text: string }) {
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

function ResultBox({ tone, text }: { tone: "error" | "neutral"; text: string }) {
  return (
    <div
      className={cn(
        "my-2 whitespace-pre-wrap rounded-lg border px-4 py-3 text-sm",
        tone === "error" ? "border-destructive/40" : "border-border",
      )}
    >
      {text}
    </div>
  );
}
