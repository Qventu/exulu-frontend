"use client";

/**
 * The two cards that ask before a skill's request actions are trusted or used:
 *
 *   IntegrationDecideApproval  the Sidekick's "Approve an integration". It
 *       loads the skill's review, renders the per-action blocks (the same ones
 *       the skill card shows) and lets Allow through only when the actions it
 *       displayed are exactly the ones the call approves (same names, same
 *       fingerprints): what is shown is what is approved. While the review
 *       loads or failed, or when the skill changed after it was listed, Allow
 *       stays off; Deny never does.
 *   ChangeDataApproval         the generic approval of `run_skill_action` for
 *       an action that changes data in another system: which address, and the
 *       values that will be sent. Allow once or Deny only.
 *
 * Both read the backend's skillRequestReview; neither parses actions.yaml.
 */

import { useQuery } from "@apollo/client";
import type { DynamicToolUIPart } from "ai";
import { useTranslations } from "next-intl";

import { AlertTriangle, CheckCircle2, Info, ShieldAlert } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { displayedFingerprints, revealHidden } from "@/lib/skills/review-display";
import type { SidekickOpOutput } from "@/lib/sidekick/types";

import { GET_CHAT_SKILL_BY_NAME, SKILL_REQUEST_REVIEW, SKILL_REQUEST_REVIEW_BY_NAME } from "../queries";
import { JumpButton, ResultBox } from "./sidekick-card-parts";
import { fingerprintsMatch, readFingerprints } from "./sidekick-op-card-data";
import type { RequestReview } from "./skill-card-data";
import { RequestConnections, RequestOutcome, type SkillReview } from "./skill-request-review";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const asText = (v: unknown): string => (typeof v === "string" ? v : v == null ? "" : typeof v === "object" ? JSON.stringify(v) : String(v));

/** The skill's review: loading, failed, or ready (null review: the skill has no request actions). */
type ReviewLookup = { status: "loading" | "failed" | "ready"; review: RequestReview | null; retry: () => void };

function useReviewOf(skillId: string | null, enabled = true): ReviewLookup & { queried: boolean } {
  const queried = enabled && !!skillId;
  const { data, loading, error, refetch } = useQuery<{ skillRequestReview: RequestReview | null }>(SKILL_REQUEST_REVIEW, {
    skip: !queried,
    fetchPolicy: "network-only",
    variables: { skillId },
  });
  return {
    queried,
    status: loading ? "loading" : error ? "failed" : "ready",
    review: !loading && !error ? (data?.skillRequestReview ?? null) : null,
    retry: () => void refetch(),
  };
}

/** The review of a skill by its name, asked of the backend directly. */
function useReviewByName(name: string): ReviewLookup & { queried: boolean } {
  const queried = name.trim() !== "";
  const { data, loading, error, refetch } = useQuery<{ skillRequestReview: RequestReview | null }>(SKILL_REQUEST_REVIEW_BY_NAME, {
    skip: !queried,
    fetchPolicy: "network-only",
    variables: { skillName: name.trim() },
  });
  return {
    queried,
    status: loading ? "loading" : error ? "failed" : "ready",
    review: !loading && !error ? (data?.skillRequestReview ?? null) : null,
    retry: () => void refetch(),
  };
}

/** The review of the skill a call names, by id or by exact name (one lookup by name when it is not an id). */
function useNamedSkillReview(reference: string): ReviewLookup {
  const isId = UUID.test(reference.trim());
  const byName = useQuery<{ skillsPagination?: { items?: Array<{ id: string; name: string }> } }>(GET_CHAT_SKILL_BY_NAME, {
    skip: isId || reference.trim() === "",
    fetchPolicy: "network-only",
    variables: { name: reference.trim() },
  });
  const items = byName.data?.skillsPagination?.items ?? [];
  const skillId = isId ? reference.trim() : items.length === 1 ? items[0].id : null;
  const review = useReviewOf(skillId);
  if (!isId) {
    if (byName.loading) return { status: "loading", review: null, retry: () => void byName.refetch?.() };
    // No match, several matches or a failed lookup: nothing is shown as approved.
    if (byName.error || !skillId) return { status: "failed", review: null, retry: () => void byName.refetch?.() };
  }
  return review;
}

/**
 * What the person was shown, for the backend: the fingerprint of every action
 * the card rendered. The backend approves against this, never against the
 * fingerprints the model put in the tool input.
 */
export const encodeReviewed = (review: RequestReview): string =>
  JSON.stringify({
    v: 1,
    kind: "integration_review",
    reviewed: Object.fromEntries(displayedFingerprints(review).map((d) => [d.action, d.fingerprint])),
  });

// ---------------------------------------------------------------------------
// The Sidekick's "Approve an integration"
// ---------------------------------------------------------------------------

export interface IntegrationDecideApprovalProps {
  input: Record<string, unknown>;
  approvalId: string | undefined;
  respond: (response: { id: string; approved: boolean; reason?: string }) => void;
}

export function IntegrationDecideApproval({ input, approvalId, respond }: IntegrationDecideApprovalProps) {
  const t = useTranslations("sidekick");
  const tChat = useTranslations("chat");
  const tr = useTranslations("chat.skillAuthor.review");
  const skill = asText(input.skill);
  const lookup = useNamedSkillReview(skill);
  const { review } = lookup;

  const matches = lookup.status === "ready" && !!review && fingerprintsMatch(displayedFingerprints(review), readFingerprints(input));
  const changedSince = lookup.status === "ready" && !matches;
  const state: SkillReview | null =
    lookup.status === "ready" && review
      ? { mode: "proposed", status: "ready", review, invalid: null, duplicates: [], blocked: false, retry: lookup.retry }
      : null;

  return (
    <Card className="mt-3 border-border bg-card">
      <CardHeader className="pb-3">
        <div className="flex items-start gap-2">
          <ShieldAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
          <div className="min-w-0 space-y-1">
            <CardTitle className="text-base font-medium">{t("op.integration.title")}</CardTitle>
            <p className="text-sm text-muted-foreground">{t("op.description")}</p>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-sm break-words">
          <span className="text-muted-foreground">{t("op.integration.skill")} </span>
          <span className="font-medium">{revealHidden(skill)}</span>
        </p>
        {input.decision === "deny" && <p className="text-sm text-muted-foreground">{t("op.integration.denyNote")}</p>}
        {lookup.status === "loading" && (
          <p role="status" className="text-sm text-muted-foreground">
            {tr("checking")}
          </p>
        )}
        {lookup.status === "failed" && (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-destructive/40 px-3 py-2 text-sm">
            <span>{tr("unavailable")}</span>
            <Button type="button" size="sm" variant="outline" onClick={lookup.retry}>
              {tr("tryAgain")}
            </Button>
          </div>
        )}
        {lookup.status === "ready" && !review && <p className="text-sm text-muted-foreground">{t("op.integration.noActions")}</p>}
        {state && <RequestConnections state={state} />}
        {changedSince && review && (
          <p role="alert" className="rounded-md border border-destructive/40 px-3 py-2 text-sm">
            {t("op.integration.mismatch")}
          </p>
        )}
        {matches && review && (
          <p className="text-sm text-muted-foreground">
            {review.approver.hosts ? t("op.integration.approvesAll") : review.approver.keys ? t("op.integration.approvesKeys") : t("op.integration.approvesNone")}
          </p>
        )}
        {approvalId && (
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button className="h-11 sm:h-9 sm:flex-1" disabled={!matches} onClick={() => review && respond({ id: approvalId, approved: true, reason: encodeReviewed(review) })}>
              {t("op.allow")}
            </Button>
            <Button
              variant="outline"
              className="h-11 text-destructive hover:text-destructive sm:h-9 sm:flex-1"
              onClick={() => respond({ id: approvalId, approved: false })}
            >
              {tChat("approval.deny")}
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

/** The approval tool's result when it changed something: what was approved, and what still waits. */
export function IntegrationDecidedResult({ output }: { output: Extract<SidekickOpOutput, { type: "sidekick_changed" }> }) {
  const t = useTranslations("sidekick");
  const name = revealHidden(output.resource.label || output.resource.id);
  const changes = [
    output.changed.includes("hosts") ? t("op.integration.changedHosts") : null,
    output.changed.includes("keys") ? t("op.integration.changedKeys") : null,
    output.changed.includes("definitions") ? t("op.integration.changedDefinitions") : null,
  ].filter((x): x is string => !!x);
  return (
    <div className="my-2 space-y-3 rounded-lg border border-border bg-card p-4">
      <div className="flex items-start gap-3">
        <CheckCircle2 aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-success" />
        <div className="min-w-0 space-y-1.5">
          <p className="text-sm font-medium">{t("op.integration.reviewed", { name })}</p>
          {changes.length > 0 && (
            <ul className="text-sm">
              {changes.map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ul>
          )}
          {output.requests && <RequestOutcome review={output.requests as unknown as RequestReview} />}
          {output.result && <p className="whitespace-pre-wrap text-xs text-muted-foreground">{output.result}</p>}
        </div>
      </div>
      <JumpButton resource={output.resource} />
    </div>
  );
}

/** The approval tool's neutral results: nothing was approved, or the skill changed after it was listed. */
export function IntegrationNothingApproved({ meanwhile, result }: { meanwhile: boolean; result: string }) {
  const t = useTranslations("sidekick");
  return (
    <div className="my-2 flex items-start gap-3 rounded-lg border border-border px-4 py-3">
      <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
      <div className="min-w-0 space-y-1">
        <p className="text-sm font-medium">{t(meanwhile ? "op.integration.changedMeanwhile" : "op.integration.nothingApproved")}</p>
        {result && <p className="whitespace-pre-wrap text-xs text-muted-foreground">{result}</p>}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// run_skill_action that changes data
// ---------------------------------------------------------------------------

/** What an action that changes data will do: where, and with which values. Rendered inside the generic approval card. */
export function ChangeDataSummary({ input }: { input: unknown }) {
  const t = useTranslations("chat.approval");
  const tr = useTranslations("chat.skillAuthor.review");
  const i = typeof input === "object" && input !== null && !Array.isArray(input) ? (input as Record<string, unknown>) : {};
  const skill = asText(i.skill);
  const actionName = asText(i.action);
  const values = typeof i.inputs === "object" && i.inputs !== null && !Array.isArray(i.inputs) ? Object.entries(i.inputs as Record<string, unknown>) : [];

  // The backend finds the skill by the name the call gives.
  const lookup = useReviewByName(skill);
  const action = lookup.review?.actions.find((a) => a.action === actionName);

  return (
    <div className="space-y-3 text-sm">
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
        <dt className="text-muted-foreground">{t("skillLabel")}</dt>
        <dd className="min-w-0 break-words">{revealHidden(skill)}</dd>
        <dt className="text-muted-foreground">{t("actionLabel")}</dt>
        <dd className="min-w-0 break-words">{revealHidden(actionName)}</dd>
      </dl>
      {lookup.queried && lookup.status === "loading" && (
        <p role="status" className="text-muted-foreground">
          {t("lookingUp")}
        </p>
      )}
      {action ? (
        <div className="space-y-1 rounded-md border p-2">
          {action.description?.trim() && <p className="font-medium break-words">{revealHidden(action.description.trim())}</p>}
          <code className="block break-all text-xs">{revealHidden(`${action.method} ${action.host}${action.path ?? ""}`)}</code>
          {(action.declaredReadOnly ?? (action.method === "POST" && !action.changesData)) && (
            <p className="text-xs text-muted-foreground">{tr("declaredReadOnly")}</p>
          )}
          <p className="flex items-start gap-1.5 break-words">
            <AlertTriangle aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-warning" />
            <span>{revealHidden(tr(action.changesData ? "changesAt" : "readsFrom", { host: action.host }))}</span>
          </p>
        </div>
      ) : (
        lookup.status !== "loading" && (
          <p role="status" className="rounded-md border border-warning/40 bg-warning/5 px-3 py-2">
            {t("lookupFailed")}
          </p>
        )
      )}
      <div className="space-y-1">
        <p className="text-xs text-muted-foreground">{t("valuesLabel")}</p>
        {values.length === 0 ? (
          <p className="text-muted-foreground">{t("noValues")}</p>
        ) : (
          <dl className="divide-y divide-border rounded-md border border-border">
            {values.map(([name, value]) => (
              <div key={name} className="grid gap-0.5 px-3 py-1.5 sm:grid-cols-[minmax(0,10rem)_1fr] sm:gap-3">
                <dt>
                  <code className="break-all text-xs">{revealHidden(name)}</code>
                </dt>
                <dd className="min-w-0 whitespace-pre-wrap break-words">{revealHidden(asText(value))}</dd>
              </div>
            ))}
          </dl>
        )}
      </div>
    </div>
  );
}

/** A request action the platform refused to run, in plain words (the result text is written for people too). */
export function SkillRequestRefused({ part }: { part: DynamicToolUIPart }) {
  const t = useTranslations("chat.approval");
  const output = part.output as { result?: unknown } | undefined;
  return <ResultBox tone="neutral" lead={t("refusedLead")} text={revealHidden(asText(output?.result))} />;
}

/** True for the output of a refused request action. */
export const isSkillRequestRefused = (part: unknown): boolean => {
  const p = part as { type?: unknown; state?: unknown; output?: unknown } | null;
  const output = p?.output as { type?: unknown } | null | undefined;
  return p?.type === "tool-run_skill_action" && p.state === "output-available" && output?.type === "skill_request_refused";
};
