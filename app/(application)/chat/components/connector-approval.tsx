"use client";

/**
 * The cards of the Sidekick's connector setup. A connector is a remote MCP
 * server each person signs in to with their own account; three of the
 * Sidekick's tools ask a super admin on a card before they do anything:
 *
 *   sidekick_connector_propose  "Allow a connection to another system?" It shows
 *       the address and every host the decision covers. Allow sends back exactly
 *       the hosts the card showed (the server approves nothing it did not ask
 *       for, so none is added, dropped or re-cased here).
 *   sidekick_connector_review   one compact row per tool with a Reads / Changes
 *       data / Off choice. The call carries only names and fingerprints, so the
 *       definitions come from the tool list shown earlier in the chat
 *       (ConnectorToolsContext); a tool whose shown definition cannot be found
 *       is listed but never decided. Save sends the choice and the fingerprint
 *       of the definition shown for each decided tool.
 *   sidekick_connector_remove   removes the connector for everyone.
 *
 * A person who may not approve never gets a card: the backend asks only a
 * super admin (needsApprovalFn). The call then runs, and the card renders its
 * result ("saved, waits for a super admin"). Every card answers through
 * respond({ id, approved, reason? }), the way the integration card does.
 */

import type { ChatAddToolApproveResponseFunction, DynamicToolUIPart } from "ai";
import { useFormatter, useTranslations } from "next-intl";
import * as React from "react";

import { CheckCircle2, Info, ShieldAlert } from "@/components/icons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { cn } from "@/lib/utils";

import {
  CONNECTOR_CHOICES,
  ConnectorToolsContext,
  connectorCardKind,
  connectorInput,
  proposeHosts,
  readConnectorOutput,
  reviewRows,
  type ConnectorCardKind,
  type ConnectorCardOutput,
  type ConnectorChoice,
  type ReviewRow,
} from "./connector-card-data";
import { ResultBox, StatusLine } from "./sidekick-card-parts";

const asText = (v: unknown): string => (typeof v === "string" ? v : v == null ? "" : String(v));

const WORKING_KEYS: Record<ConnectorCardKind, string> = {
  propose: "tools.connectorPropose",
  review: "tools.connectorReview",
  remove: "tools.connectorRemove",
};

export interface ConnectorCardProps {
  part: DynamicToolUIPart;
  addToolApprovalResponse: ChatAddToolApproveResponseFunction;
}

export function ConnectorCard({ part, addToolApprovalResponse }: ConnectorCardProps) {
  const t = useTranslations("sidekick");
  const kind = connectorCardKind(part);
  const output = React.useMemo(() => readConnectorOutput(part), [part]);
  if (!kind) return null;

  if (part.state === "input-streaming") return <StatusLine icon="spinner" text={t("op.preparing")} />;

  const approved = (part as { approval?: { approved?: boolean } }).approval?.approved;
  if (approved === false || part.state === "output-denied") return <StatusLine icon="denied" text={t("op.denied")} />;

  if (part.state === "output-error") return <ResultBox tone="error" lead={t("op.errorLead")} text={part.errorText ?? ""} />;

  if (part.state === "output-available") {
    if ((part as { preliminary?: boolean }).preliminary === true) {
      return <StatusLine icon="spinner" text={t("working.tool", { label: t(WORKING_KEYS[kind]) })} />;
    }
    if (!output) return <ResultBox tone="neutral" lead={t("op.unknownResult")} text={asText(part.output)} />;
    return <ConnectorResult output={output} />;
  }

  if (part.state !== "approval-requested") {
    return <StatusLine icon="spinner" text={t("working.tool", { label: t(WORKING_KEYS[kind]) })} />;
  }

  const approvalId = (part as { approval?: { id?: string } }).approval?.id;
  const input = connectorInput(part);
  const respond = addToolApprovalResponse;
  if (kind === "propose") return <ProposeCard input={input} approvalId={approvalId} respond={respond} />;
  if (kind === "review") return <ReviewCard input={input} approvalId={approvalId} respond={respond} />;
  return <RemoveCard input={input} approvalId={approvalId} respond={respond} />;
}

type Respond = ChatAddToolApproveResponseFunction;

function CardShell({ title, children }: { title: string; children: React.ReactNode }) {
  const t = useTranslations("sidekick");
  return (
    <Card className="mt-3 border-border bg-card">
      <CardHeader className="pb-3">
        <div className="flex items-start gap-2">
          <ShieldAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
          <div className="min-w-0 space-y-1">
            <CardTitle className="text-base font-medium">{title}</CardTitle>
            <p className="text-sm text-muted-foreground">{t("op.description")}</p>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">{children}</CardContent>
    </Card>
  );
}

function Buttons({
  approvalId,
  respond,
  confirm,
  cancel,
  onConfirm,
  disabled,
}: {
  approvalId: string | undefined;
  respond: Respond;
  confirm: string;
  cancel: string;
  onConfirm: (id: string) => void;
  disabled?: boolean;
}) {
  if (!approvalId) return null;
  return (
    <div className="flex flex-col gap-2 sm:flex-row">
      <Button className="h-11 sm:h-9 sm:flex-1" disabled={disabled} onClick={() => onConfirm(approvalId)}>
        {confirm}
      </Button>
      <Button
        variant="outline"
        className="h-11 text-destructive hover:text-destructive sm:h-9 sm:flex-1"
        onClick={() => respond({ id: approvalId, approved: false })}
      >
        {cancel}
      </Button>
    </div>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-0.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-all text-sm font-medium">{children}</dd>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Propose
// ---------------------------------------------------------------------------

function ProposeCard({ input, approvalId, respond }: { input: Record<string, unknown>; approvalId: string | undefined; respond: Respond }) {
  const t = useTranslations("sidekick.connector.propose");
  const tChat = useTranslations("chat");
  const tOp = useTranslations("sidekick.op");
  const { address, contact, signIn, all } = proposeHosts(input);
  return (
    <CardShell title={t("title")}>
      <dl className="space-y-2">
        <Fact label={t("name")}>{asText(input.name)}</Fact>
        <Fact label={t("address")}>{address}</Fact>
        {contact && (
          <Fact label={t("contact")}>
            <span>{contact}</span>
          </Fact>
        )}
        {signIn.length > 0 && (
          <Fact label={t("signIn")}>
            <ul className="space-y-0.5">
              {signIn.map((h) => (
                <li key={h}>{h}</li>
              ))}
            </ul>
          </Fact>
        )}
      </dl>
      {(!contact || all.length === 0) && (
        <p role="alert" className="rounded-md border border-destructive/40 px-3 py-2 text-sm">
          {t("noHost")}
        </p>
      )}
      <p className="text-sm text-muted-foreground">{t("explain")}</p>
      <Buttons
        approvalId={approvalId}
        respond={respond}
        confirm={tOp("allow")}
        cancel={tChat("approval.deny")}
        disabled={!contact}
        onConfirm={(id) => respond({ id, approved: true, reason: JSON.stringify({ v: 1, kind: "connector_propose", hosts: all }) })}
      />
    </CardShell>
  );
}

// ---------------------------------------------------------------------------
// Review
// ---------------------------------------------------------------------------

const LONG_DESCRIPTION = 140;

function ToolRow({ row, choice, onChoose }: { row: ReviewRow; choice: ConnectorChoice; onChoose: (c: ConnectorChoice) => void }) {
  const t = useTranslations("sidekick.connector.review");
  const uid = React.useId();
  const descId = `${uid}-description`;
  const [open, setOpen] = React.useState(false);
  const shown = row.shown;
  const description = shown?.description.trim() ?? "";
  const long = description.length > LONG_DESCRIPTION || description.includes("\n");
  return (
    <li className="space-y-1.5 px-3 py-2">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <code className="break-all text-xs font-medium">{row.name}</code>
        {shown?.state === "new" && <Badge variant="info">{t("isNew")}</Badge>}
        {shown?.state === "changed" && <Badge variant="warning">{t("isChanged")}</Badge>}
      </div>
      {shown ? (
        <>
          <p id={descId} className={cn("whitespace-pre-wrap break-words text-xs text-muted-foreground", long && !open && "line-clamp-2")}>
            {description || t("noDescription")}
          </p>
          {open && shown.descriptionTruncated && <p className="text-xs italic text-muted-foreground">{t("descriptionTruncated")}</p>}
          {long && (
            <button
              type="button"
              aria-expanded={open}
              aria-controls={descId}
              aria-label={`${open ? t("showLess") : t("showMore")}: ${row.name}`}
              onClick={() => setOpen((o) => !o)}
              className="rounded text-xs underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {open ? t("showLess") : t("showMore")}
            </button>
          )}
          <RadioGroup
            aria-label={t("choiceFor", { tool: row.name })}
            value={choice}
            onValueChange={(v) => onChoose(v as ConnectorChoice)}
            className="flex flex-wrap gap-x-4 gap-y-1"
          >
            {CONNECTOR_CHOICES.map((c) => (
              <div key={c} className="flex items-center gap-1.5">
                <RadioGroupItem id={`${uid}-${c}`} value={c} />
                <Label htmlFor={`${uid}-${c}`} className="cursor-pointer text-sm font-normal">
                  {t(c)}
                </Label>
              </div>
            ))}
          </RadioGroup>
        </>
      ) : (
        <p className="text-xs text-muted-foreground">{t("unavailable")}</p>
      )}
    </li>
  );
}

function ReviewCard({ input, approvalId, respond }: { input: Record<string, unknown>; approvalId: string | undefined; respond: Respond }) {
  const t = useTranslations("sidekick.connector.review");
  const tName = useTranslations("sidekick.connector.propose");
  const tChat = useTranslations("chat");
  const snapshots = React.useContext(ConnectorToolsContext);
  const rows = React.useMemo(() => reviewRows(input, snapshots), [input, snapshots]);
  const [chosen, setChosen] = React.useState<Record<string, ConnectorChoice>>({});
  const format = useFormatter();
  const list = snapshots.get(asText(input.connector).toLowerCase());
  const storedAt = list?.source === "stored" && list.storedAt ? new Date(list.storedAt) : null;
  const decided = rows.filter((r) => r.shown);
  const connector = asText(input.connector);
  const choiceOf = (r: ReviewRow) => chosen[r.name] ?? r.initial;

  return (
    <CardShell title={t("title")}>
      {list?.source === "stored" && (
        <p role="note" className="rounded-md border border-warning/40 bg-warning/5 px-3 py-2 text-sm">
          {storedAt && !Number.isNaN(storedAt.getTime())
            ? t("storedOn", { date: format.dateTime(storedAt, { dateStyle: "medium" }) })
            : t("stored")}
        </p>
      )}
      <p className="text-sm text-muted-foreground">{t("explain")}</p>
      <dl>
        <Fact label={tName("name")}>
          {connector} <span className="font-normal text-muted-foreground">({t("count", { count: rows.length })})</span>
        </Fact>
      </dl>
      {decided.length === 0 && (
        <p role="alert" className="rounded-md border border-destructive/40 px-3 py-2 text-sm">
          {t("none")}
        </p>
      )}
      {rows.length > 0 && (
        <div
          role="region"
          aria-label={t("list", { name: connector })}
          tabIndex={0}
          className="max-h-96 overflow-y-auto rounded-md border border-border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ul className="divide-y divide-border">
            {rows.map((r) => (
              <ToolRow key={r.name} row={r} choice={choiceOf(r)} onChoose={(c) => setChosen((prev) => ({ ...prev, [r.name]: c }))} />
            ))}
          </ul>
        </div>
      )}
      <Buttons
        approvalId={approvalId}
        respond={respond}
        confirm={t("save")}
        cancel={tChat("approval.deny")}
        disabled={decided.length === 0}
        onConfirm={(id) =>
          respond({
            id,
            approved: true,
            reason: JSON.stringify({
              v: 1,
              kind: "connector_review",
              tools: Object.fromEntries(decided.map((r) => [r.name, { choice: choiceOf(r), fingerprint: r.fingerprint }])),
            }),
          })
        }
      />
    </CardShell>
  );
}

// ---------------------------------------------------------------------------
// Remove
// ---------------------------------------------------------------------------

function RemoveCard({ input, approvalId, respond }: { input: Record<string, unknown>; approvalId: string | undefined; respond: Respond }) {
  const t = useTranslations("sidekick.connector.remove");
  const tName = useTranslations("sidekick.connector.propose");
  return (
    <CardShell title={t("title")}>
      <dl>
        <Fact label={tName("name")}>{asText(input.connector)}</Fact>
      </dl>
      <div className="text-sm">
        <p>{t("explain")}</p>
        <ul className="mt-1 list-disc space-y-0.5 pl-5">
          <li>{t("signIns")}</li>
          <li>{t("agents")}</li>
        </ul>
      </div>
      <Buttons
        approvalId={approvalId}
        respond={respond}
        confirm={t("confirm")}
        cancel={t("cancel")}
        onConfirm={(id) => respond({ id, approved: true })}
      />
    </CardShell>
  );
}

// ---------------------------------------------------------------------------
// Results
// ---------------------------------------------------------------------------

const PROPOSE_LEAD = {
  saved_waiting: "result.savedWaiting",
  needs_address: "result.needsAddress",
  set_up: "result.setUp",
  no_sign_in: "result.noSignIn",
} as const;

function ConnectorResult({ output }: { output: ConnectorCardOutput }) {
  const t = useTranslations("sidekick");
  const tc = useTranslations("sidekick.connector");
  switch (output.type) {
    case "sidekick_no_access":
      return <ResultBox tone="neutral" lead={t("op.noAccessLead")} text={output.result} />;
    case "sidekick_error":
      return <ResultBox tone="error" lead={t("op.errorLead")} text={output.result} />;
    case "sidekick_changed_meanwhile":
      return <Done icon="info" lead={tc("result.changedMeanwhile")} text={output.result} />;
    case "sidekick_connector_remove":
      return <Done lead={tc("result.removed", { name: output.name })} text={output.result} />;
    case "sidekick_connector_propose":
      return (
        <Done lead={tc(PROPOSE_LEAD[output.state], { name: output.name })} text={output.result}>
          <StillToDo waits={output.waitsFor} />
        </Done>
      );
    case "sidekick_connector_review":
      return (
        <Done lead={tc("result.reviewed", { count: output.pinned.length, name: output.name })} text={output.result}>
          {output.pinned.length > 0 && (
            <ul className="space-y-0.5 text-xs">
              {output.pinned.map((p) => (
                <li key={p.name} className="flex flex-wrap gap-x-2">
                  <code className="break-all">{p.name}</code>
                  <span className="text-muted-foreground">{tc(`review.${p.choice}`)}</span>
                </li>
              ))}
            </ul>
          )}
          <StillToDo waits={output.waitsFor} />
        </Done>
      );
  }
}

function StillToDo({ waits }: { waits: string[] }) {
  const tc = useTranslations("sidekick.connector");
  if (waits.length === 0) return null;
  return (
    <div className="text-xs">
      <p className="text-muted-foreground">{tc("result.stillToDo")}</p>
      <ul className="list-disc pl-5">
        {waits.map((w) => (
          <li key={w}>{tc(`result.${w}`)}</li>
        ))}
      </ul>
    </div>
  );
}

function Done({ lead, text, icon = "done", children }: { lead: string; text: string; icon?: "done" | "info"; children?: React.ReactNode }) {
  const Icon = icon === "done" ? CheckCircle2 : Info;
  return (
    <div className="my-2 flex items-start gap-3 rounded-lg border border-border bg-card p-4">
      <Icon aria-hidden="true" className={cn("mt-0.5 size-4 shrink-0", icon === "done" ? "text-success" : "text-muted-foreground")} />
      <div className="min-w-0 space-y-1.5">
        <p className="text-sm font-medium">{lead}</p>
        {text && <p className="whitespace-pre-wrap text-xs text-muted-foreground">{text}</p>}
        {children}
      </div>
    </div>
  );
}

