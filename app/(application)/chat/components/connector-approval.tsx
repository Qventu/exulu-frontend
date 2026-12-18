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
 *       data / Off choice. The call names the connector only: the card loads
 *       the stored tool list from the server itself (a large server's
 *       definitions do not fit into a tool result). Save sends the choice and
 *       the fingerprint of the definition shown for each tool.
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
import { loadConnectorReviewList } from "@/lib/connectors";
import { revealHidden } from "@/lib/skills/review-display";
import { cn } from "@/lib/utils";

import {
  CONNECTOR_CHOICES,
  connectorCardKind,
  connectorInput,
  isConnectorAppResultPart,
  proposeHosts,
  readConnectorOutput,
  parseReviewList,
  reviewRows,
  type ConnectorCardKind,
  type ConnectorCardOutput,
  type ConnectorChoice,
  type ConnectorReviewList,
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
  // The app details tool asks on no card; its finished result carries the redirect address as a fact.
  if (isConnectorAppResultPart(part) && output) return <ConnectorResult output={output} callName={asText(connectorInput(part).connector)} />;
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
    return <ConnectorResult output={output} callName={asText(connectorInput(part).connector)} />;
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
  destructive,
}: {
  approvalId: string | undefined;
  respond: Respond;
  confirm: string;
  cancel: string;
  onConfirm: (id: string) => void;
  disabled?: boolean;
  /** The confirm button destroys something (Remove): it is the red one, and Cancel is neutral. */
  destructive?: boolean;
}) {
  if (!approvalId) return null;
  return (
    <div className="flex flex-col gap-2 sm:flex-row">
      <Button
        variant={destructive ? "destructive" : "default"}
        className="h-11 sm:h-9 sm:flex-1"
        disabled={disabled}
        onClick={() => onConfirm(approvalId)}
      >
        {confirm}
      </Button>
      <Button
        variant="outline"
        className={cn("h-11 sm:h-9 sm:flex-1", !destructive && "text-destructive hover:text-destructive")}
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
        <Fact label={t("name")}>
          <code className="text-xs">{revealHidden(asText(input.name))}</code>
        </Fact>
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
  const description = shown.description.trim();
  const long = description.length > LONG_DESCRIPTION || description.includes("\n");
  const inputs = shown.inputs;
  // The inputs are shown in the expanded row, so a row with inputs can always be expanded.
  const expandable = long || inputs.length > 0 || shown.inputsTruncated === true;
  return (
    <li className="space-y-1.5 px-3 py-2">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <code className="break-all text-xs font-medium">{revealHidden(row.name)}</code>
        {shown.state === "new" && <Badge variant="info">{t("isNew")}</Badge>}
        {shown.state === "changed" && <Badge variant="warning">{t("isChanged")}</Badge>}
      </div>
      <>
          <p id={descId} className={cn("whitespace-pre-wrap break-words text-xs text-muted-foreground", long && !open && "line-clamp-2")}>
            {description ? revealHidden(description) : t("noDescription")}
          </p>
          {shown.descriptionTruncated && <p className="text-xs italic text-muted-foreground">{t("descriptionTruncated")}</p>}
          {open && (inputs.length > 0 || shown.inputsTruncated) && (
            <div className="space-y-1">
              <p className="text-xs text-muted-foreground">{t("inputs")}</p>
              <ul className="space-y-1">
                {inputs.map((input, i) => (
                  <li key={`${i}-${input.name}`} className="flex flex-wrap items-baseline gap-x-2 text-xs">
                    <code className="break-all font-medium">{revealHidden(input.name)}</code>
                    <span className="text-muted-foreground">{revealHidden(input.type)}</span>
                    {input.required && <span className="text-muted-foreground">{t("required")}</span>}
                    {input.description && (
                      <span className="min-w-0 basis-full whitespace-pre-wrap break-words text-muted-foreground">{revealHidden(input.description)}</span>
                    )}
                  </li>
                ))}
              </ul>
              {shown.inputsTruncated && <p className="text-xs italic text-muted-foreground">{t("inputsTruncated")}</p>}
            </div>
          )}
          {expandable && (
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
    </li>
  );
}

type ReviewLoad = { status: "loading" } | { status: "failed" } | { status: "ready"; list: ConnectorReviewList };

/** The stored tool list of `connector`, loaded when the card appears; `retry` loads it again. */
function useReviewList(connector: string): { load: ReviewLoad; retry: () => void } {
  const [attempt, setAttempt] = React.useState(0);
  const [load, setLoad] = React.useState<ReviewLoad>({ status: "loading" });
  React.useEffect(() => {
    let current = true;
    setLoad({ status: "loading" });
    loadConnectorReviewList(connector)
      .then((json) => {
        if (!current) return;
        const list = parseReviewList(json);
        setLoad(list ? { status: "ready", list } : { status: "failed" });
      })
      .catch(() => {
        if (current) setLoad({ status: "failed" });
      });
    return () => {
      current = false;
    };
  }, [connector, attempt]);
  return { load, retry: () => setAttempt((n) => n + 1) };
}

function ReviewCard({ input, approvalId, respond }: { input: Record<string, unknown>; approvalId: string | undefined; respond: Respond }) {
  const t = useTranslations("sidekick.connector.review");
  const tName = useTranslations("sidekick.connector.propose");
  const tChat = useTranslations("chat");
  const connector = asText(input.connector);
  const { load, retry } = useReviewList(connector);
  const list = load.status === "ready" ? load.list : null;
  const rows = React.useMemo(() => reviewRows(list), [list]);
  // A Map: a provider's tool may be named "constructor" or "__proto__".
  const [chosen, setChosen] = React.useState<ReadonlyMap<string, ConnectorChoice>>(() => new Map());
  const format = useFormatter();
  const storedAt = list && !list.own && list.storedAt ? new Date(list.storedAt) : null;
  const decided = rows;
  const choiceOf = (r: ReviewRow) => chosen.get(r.name) ?? r.initial;

  return (
    <CardShell title={t("title")}>
      {list && !list.own && rows.length > 0 && (
        <p role="note" className="rounded-md border border-warning/40 bg-warning/5 px-3 py-2 text-sm">
          {storedAt && !Number.isNaN(storedAt.getTime())
            ? t("storedOn", { date: format.dateTime(storedAt, { dateStyle: "medium" }) })
            : t("stored")}
        </p>
      )}
      <p className="text-sm text-muted-foreground">{t("explain")}</p>
      <dl>
        <Fact label={tName("name")}>
          {revealHidden(connector)}
          {list && <span className="font-normal text-muted-foreground"> ({t("count", { count: rows.length })})</span>}
        </Fact>
      </dl>
      {load.status === "loading" && (
        <p role="status" className="text-sm text-muted-foreground">
          {t("loading")}
        </p>
      )}
      {load.status === "failed" && (
        <div role="alert" className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-md border border-destructive/40 px-3 py-2 text-sm">
          <span>{t("loadFailed")}</span>
          <Button variant="outline" size="sm" onClick={retry}>
            {t("retry")}
          </Button>
        </div>
      )}
      {list && rows.length === 0 && (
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
              <ToolRow key={r.name} row={r} choice={choiceOf(r)} onChoose={(c) => setChosen((prev) => new Map(prev).set(r.name, c))} />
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
              // Object.fromEntries defines own properties, so "__proto__" or "constructor" is a plain key here.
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
        <Fact label={tName("name")}>
          <code className="text-xs">{revealHidden(asText(input.connector))}</code>
        </Fact>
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
        destructive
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
  unknown: "result.unknownState",
} as const;

/** The result's facts that a person copies or checks (addresses, hosts), labelled and in full. */
function ResultFacts({ facts }: { facts: Array<[label: string, value: string | undefined]> }) {
  const shown = facts.filter((f): f is [string, string] => !!f[1]);
  if (shown.length === 0) return null;
  return (
    <dl className="space-y-1.5">
      {shown.map(([label, value]) => (
        <Fact key={label} label={label}>
          <span className="select-text">{value}</span>
        </Fact>
      ))}
    </dl>
  );
}

function ConnectorResult({ output, callName }: { output: ConnectorCardOutput; callName: string }) {
  const t = useTranslations("sidekick");
  const tc = useTranslations("sidekick.connector");
  switch (output.type) {
    case "sidekick_no_access":
      return <ResultBox tone="neutral" lead={t("op.noAccessLead")} text={output.result} />;
    case "sidekick_error":
      return <ResultBox tone="error" lead={t("op.errorLead")} text={output.result} />;
    case "sidekick_changed_meanwhile":
      return <Done icon="info" lead={tc("result.changedMeanwhile")} />;
    case "sidekick_connector_remove":
      return <Done lead={tc("result.removed", { name: output.name || callName })} />;
    case "sidekick_connector_propose":
      return (
        <Done icon={output.state === "unknown" ? "info" : "done"} lead={tc(PROPOSE_LEAD[output.state], { name: output.name || callName })}>
          <ResultFacts
            facts={[
              [tc("result.signInHost"), output.signInHost],
              [tc("result.redirectAddress"), output.redirectAddress],
              [tc("result.extraHost"), output.host],
            ]}
          />
          <StillToDo waits={output.waitsFor} />
        </Done>
      );
    case "sidekick_connector_app":
      return (
        <Done lead={tc("result.appSaved", { name: output.name || callName })}>
          <ResultFacts facts={[[tc("result.redirectAddress"), output.redirectAddress]]} />
          <StillToDo waits={output.waitsFor} />
        </Done>
      );
    case "sidekick_connector_review":
      return (
        <Done lead={tc("result.reviewed", { count: output.pinned.length, name: output.name })}>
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

/**
 * A finished step: the lead in the person's language, then the facts. The tool's own `result` sentence is
 * written for the model, in English, so it is not shown here (it stood under a German lead on a German screen).
 */
function Done({ lead, icon = "done", children }: { lead: string; icon?: "done" | "info"; children?: React.ReactNode }) {
  const Icon = icon === "done" ? CheckCircle2 : Info;
  return (
    <div className="my-2 flex items-start gap-3 rounded-lg border border-border bg-card p-4">
      <Icon aria-hidden="true" className={cn("mt-0.5 size-4 shrink-0", icon === "done" ? "text-success" : "text-muted-foreground")} />
      <div className="min-w-0 space-y-1.5">
        <p className="text-sm font-medium">{lead}</p>
        {children}
      </div>
    </div>
  );
}

