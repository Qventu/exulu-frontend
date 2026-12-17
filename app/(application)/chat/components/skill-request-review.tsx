"use client";

/**
 * The review half of the skill card. Approving the card is the review of what
 * a skill connects to, so this shows in plain words, per action, which address
 * it calls (reads or changes data) and which stored keys it sends there, what
 * this person's own approval will and will not do, and the full text of every
 * file (a line diff against the previous version on an update).
 *
 * The card never looks clean when it could not check: while the review loads,
 * when it failed, or when two files share a path, approving is disabled.
 *
 * The action list comes from the backend's skillRequestReview query, not from
 * parsing actions.yaml here: the server decides host and key states, and no
 * YAML parser is a frontend dependency.
 */

import { useQuery } from "@apollo/client";
import { ChevronDown, ChevronRight } from "@/components/icons";
import { useTranslations } from "next-intl";
import * as React from "react";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { skillsApi } from "@/lib/api/skills";
import { duplicatePaths, normalizeSkillPath, revealHidden, UUID } from "@/lib/skills/review-display";
import { isDeclaredReadOnly, readRequestReview, type RequestReview } from "@/lib/skills/request-review";
import { cn } from "@/lib/utils";

import { GET_CHAT_SKILL_BY_NAME, SKILL_REQUEST_REVIEW } from "../queries";
import { lineDiff, type SkillProposal } from "./skill-card-data";

const ACTIONS_FILE = "actions.yaml";
/** The backend's lead for a file it rejects; what follows is the reason. */
const INVALID_PREFIX = "actions.yaml is not valid: ";

/** How a skill is named to the backend: by id when the reference is one, else by its exact name. */
export const skillRef = (reference: string): { skillId: string } | { skillName: string } => (UUID.test(reference) ? { skillId: reference } : { skillName: reference });

/** The review of a skill: loading, failed (also when the answer is not a review), or ready (null: no request actions). */
export type ReviewLookup = {
  status: "loading" | "failed" | "ready";
  review: RequestReview | null;
  /** The GraphQL error messages of a failure. */
  messages: string[];
  retry: () => void;
};

/**
 * The one review query: the saved skill (by id or exact name), a file not saved
 * yet (`actionsYaml`), or both. Nothing is asked while `enabled` is false.
 */
export function useRequestReview(variables: { skillId?: string; skillName?: string; actionsYaml?: string }, enabled: boolean): ReviewLookup & { queried: boolean } {
  const { data, loading, error, refetch } = useQuery<{ skillRequestReview: unknown }>(SKILL_REQUEST_REVIEW, {
    skip: !enabled,
    fetchPolicy: "network-only",
    notifyOnNetworkStatusChange: true,
    variables,
  });
  const raw = data?.skillRequestReview ?? null;
  const read = React.useMemo(() => readRequestReview(raw), [raw]);
  const malformed = raw !== null && read === null;
  const messages = ((error as { graphQLErrors?: Array<{ message?: string }> } | undefined)?.graphQLErrors ?? []).flatMap((e) => (e.message ? [e.message] : []));
  return {
    queried: enabled,
    status: loading ? "loading" : error || malformed ? "failed" : "ready",
    review: !loading && !error ? read : null,
    messages,
    retry: () => void refetch(),
  };
}

/**
 * The id of the skill an update names, for the file API (the previous version): the
 * reference itself when it is an id, else the one skill whose name is exactly it
 * (case-sensitive, like the backend). Anything else is unresolved.
 */
export function useSkillIdByName(reference: string, enabled: boolean): { id: string | null; resolving: boolean } {
  const isId = UUID.test(reference);
  const { data, loading } = useQuery<{ skillsPagination?: { items?: Array<{ id: string; name: string }> } }>(GET_CHAT_SKILL_BY_NAME, {
    skip: !enabled || isId || reference === "",
    fetchPolicy: "network-only",
    variables: { name: reference },
  });
  if (!enabled || reference === "") return { id: null, resolving: false };
  if (isId) return { id: reference, resolving: false };
  const exact = (data?.skillsPagination?.items ?? []).filter((s) => s.name === reference);
  return { id: exact.length === 1 ? exact[0].id : null, resolving: loading };
}

/**
 * proposed: the proposal carries an actions.yaml, so approving reviews it.
 * stored:   an update without one; the saved actions stay as they are.
 * removed:  an update that deletes actions.yaml.
 */
export type ReviewMode = "proposed" | "stored" | "removed" | "none";

export type SkillReview = {
  mode: ReviewMode;
  status: "idle" | "loading" | "error" | "ready";
  review: RequestReview | null;
  /** The server rejected the file: the reason it gave (after its fixed lead). */
  invalid: string | null;
  duplicates: string[];
  /** Approve must stay disabled: the person has not seen what they would approve. */
  blocked: boolean;
  retry: () => void;
};

export function useSkillReview(proposal: SkillProposal | null, enabled: boolean): SkillReview {
  const yaml = proposal?.files.find((f) => normalizeSkillPath(f.path) === ACTIONS_FILE)?.content;
  const deletes = !!proposal?.deletePaths.some((p) => normalizeSkillPath(p) === ACTIONS_FILE);
  const isUpdate = proposal?.kind === "update";
  const reference = isUpdate ? (proposal?.name ?? "") : "";
  const mode: ReviewMode = !enabled || !proposal ? "none" : yaml !== undefined ? "proposed" : deletes && isUpdate ? "removed" : isUpdate && reference !== "" ? "stored" : "none";
  const lookup = useRequestReview(mode === "stored" ? skillRef(reference) : { ...(isUpdate && reference !== "" ? skillRef(reference) : {}), actionsYaml: yaml }, mode === "proposed" || mode === "stored");
  const duplicates = proposal ? duplicatePaths(proposal.files.map((f) => f.path)) : [];
  const queried = mode === "proposed" || mode === "stored";
  const status: SkillReview["status"] = !queried ? "idle" : lookup.status === "loading" ? "loading" : lookup.status === "failed" ? "error" : "ready";
  // Only the backend's own verdict on the file is shown as one; any other failure could not be checked.
  const verdict = lookup.messages.find((m) => m.startsWith(INVALID_PREFIX));
  return {
    mode,
    status,
    review: status === "ready" ? lookup.review : null,
    invalid: status === "error" && mode === "proposed" && verdict !== undefined ? verdict.slice(INVALID_PREFIX.length) : null,
    duplicates,
    blocked: duplicates.length > 0 || (mode === "proposed" && (status === "loading" || status === "error")),
    retry: lookup.retry,
  };
}

type Previous = { state: "new" } | { state: "existing"; content: string | null };
type PreviousVersion = { status: "unresolved" | "loading" | "loaded" | "failed"; files: Record<string, Previous> };

/** The previous version's text of each proposed file: one tree call, then one file call per proposed file. */
function usePreviousFiles(skillId: string | null, paths: string[], enabled: boolean): PreviousVersion {
  const [result, setResult] = React.useState<PreviousVersion>({ status: "loading", files: {} });
  const wanted = paths.map(normalizeSkillPath).join("\n");
  React.useEffect(() => {
    if (!enabled || !skillId) return;
    let cancelled = false;
    setResult({ status: "loading", files: {} });
    (async () => {
      try {
        const tree = (await skillsApi.files(skillId)) as { tree?: unknown };
        const nodes: Array<{ path: string; key: string }> = [];
        const walk = (n: unknown) => {
          const node = n as { type?: string; path?: string; key?: string; children?: unknown[] };
          if (node?.type === "file" && node.path && node.key) nodes.push({ path: normalizeSkillPath(node.path), key: node.key });
          node?.children?.forEach(walk);
        };
        walk(tree.tree);
        const entries = await Promise.all(
          wanted.split("\n").filter(Boolean).map(async (path): Promise<[string, Previous]> => {
            const node = nodes.find((x) => x.path === path);
            if (!node) return [path, { state: "new" }];
            const out = await skillsApi.file(skillId, node.key);
            return [path, { state: "existing", content: typeof out.content === "string" ? out.content : null }];
          }),
        );
        if (!cancelled) setResult({ status: "loaded", files: Object.fromEntries(entries) });
      } catch {
        if (!cancelled) setResult({ status: "failed", files: {} });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [enabled, skillId, wanted]);
  if (!enabled) return { status: "loaded", files: {} };
  return skillId ? result : { status: "unresolved", files: {} };
}

const Hidden = ({ children }: { children: string }) => <>{revealHidden(children)}</>;

function KeyList({ review, action, label }: { review: RequestReview; action: RequestReview["actions"][number]; label: string }) {
  const t = useTranslations("chat.skillAuthor.review");
  if (action.keys.length === 0) return null;
  return (
    <ul aria-label={label} className="space-y-1 pl-3">
      {action.keys.map((k) => {
        const states = [
          k.granted && k.stored ? t("keyReady") : null,
          !k.granted ? (review.approver.keys ? t("keyWillBeGranted") : t("keyNeedsManager")) : null,
          !k.stored ? t("keyNotStored") : null,
        ].filter(Boolean);
        return (
          <li key={k.name} className="flex flex-wrap items-baseline gap-x-2">
            <code className="break-all">
              <Hidden>{k.name}</Hidden>
            </code>
            <span className="text-xs text-muted-foreground">{states.join(" · ")}</span>
          </li>
        );
      })}
    </ul>
  );
}

function ActionBlock({ review, action, showDefinition }: { review: RequestReview; action: RequestReview["actions"][number]; showDefinition: boolean }) {
  const t = useTranslations("chat.skillAuthor.review");
  return (
    <li aria-label={revealHidden(action.action)} className="space-y-1 rounded-md border p-2">
      <p className="font-medium break-words">
        <Hidden>{action.description?.trim() || action.action}</Hidden>
      </p>
      <code className="block break-all text-xs" title={action.fingerprint}>
        <Hidden>{`${action.method} ${action.host}${action.path ?? ""}`}</Hidden>
      </code>
      <p className="break-words">
        <Hidden>{t(action.changesData ? "changesAt" : "readsFrom", { host: action.host })}</Hidden>
      </p>
      {isDeclaredReadOnly(action) && <p className="text-xs text-muted-foreground">{t("declaredReadOnly")}</p>}
      <p className="text-xs text-muted-foreground">
        <span>{t("address")} </span>
        <span className={cn(!action.hostApproved && "font-medium text-foreground")}>{action.hostApproved ? t("hostApproved") : t("hostNew")}</span>
      </p>
      <KeyList review={review} action={action} label={t("keysOf", { name: revealHidden(action.action) })} />
      {showDefinition && !action.definitionApproved && <p className="text-xs font-medium">{t("needsReview")}</p>}
    </li>
  );
}

/** What the skill connects to (proposed) or what is already saved and stays as it is (stored). */
export function RequestConnections({ state }: { state: SkillReview }) {
  const t = useTranslations("chat.skillAuthor.review");
  if (state.mode === "removed") return <p className="rounded-md border border-destructive/40 px-3 py-2 text-sm">{t("removesActions")}</p>;
  if (state.mode !== "proposed" && state.mode !== "stored") return null;
  const stored = state.mode === "stored";
  if (state.status === "loading") return stored ? <p role="status" className="text-sm text-muted-foreground">{t("checking")}</p> : null;
  // The saved connections could not be read: say so rather than show nothing (approving the files stays possible).
  if (stored && state.status === "error") {
    return (
      <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-destructive/40 px-3 py-2 text-sm">
        <span>{t("unavailable")}</span>
        <Button type="button" size="sm" variant="outline" onClick={state.retry}>
          {t("tryAgain")}
        </Button>
      </div>
    );
  }
  if (!state.review) return null;
  return (
    <div className="space-y-2 rounded-md border p-3 text-sm">
      <p className="font-medium">{stored ? t("alreadySaved") : t("connectsTo")}</p>
      <ul className="space-y-2">
        {state.review.actions.map((a) => (
          <ActionBlock key={a.action} review={state.review!} action={a} showDefinition={stored} />
        ))}
      </ul>
    </div>
  );
}

/** Directly above the buttons: why approving is disabled, or what this person's approval does. */
export function ReviewGate({ state }: { state: SkillReview }) {
  const t = useTranslations("chat.skillAuthor.review");
  const warn = "rounded-md border border-destructive/40 px-3 py-2 text-sm";
  const notes: React.ReactNode[] = [];
  for (const path of state.duplicates) notes.push(<p key={`dup-${path}`} role="alert" className={warn}>{t("duplicatePath", { path: revealHidden(path) })}</p>);
  if (state.mode === "proposed" && state.status === "loading") notes.push(<p key="loading" role="status" className="text-sm text-muted-foreground">{t("checking")}</p>);
  if (state.mode === "proposed" && state.status === "error") {
    notes.push(
      <div key="error" role="alert" className={cn(warn, "flex flex-wrap items-center justify-between gap-2")}>
        <span>{state.invalid !== null ? t("invalid", { message: revealHidden(state.invalid) }) : t("unavailable")}</span>
        {state.invalid === null && (
          <Button type="button" size="sm" variant="outline" onClick={state.retry}>
            {t("tryAgain")}
          </Button>
        )}
      </div>,
    );
  }
  if (state.mode === "proposed" && state.status === "ready") {
    notes.push(
      state.review ? (
        <p key="line" className="text-sm text-muted-foreground">{state.review.approver.hosts ? t("approvesAll") : state.review.approver.keys ? t("approvesKeys") : t("approvesSkillOnly")}</p>
      ) : (
        <p key="none" className="text-sm text-muted-foreground">{t("noRequestActions")}</p>
      ),
    );
  }
  if (state.mode === "stored") notes.push(<p key="stored" className="text-sm text-muted-foreground">{t("approvesFilesOnly")}</p>);
  return notes.length > 0 ? <div className="space-y-2">{notes}</div> : null;
}

/** After the save: what is ready and what waits for whom, per action. */
export function RequestOutcome({ review }: { review: RequestReview }) {
  const t = useTranslations("chat.skillAuthor.review");
  const ready = review.actions.filter((a) => a.ready).length;
  const lines: Array<{ id: string; text: string }> = [];
  if (ready > 0) lines.push({ id: "ready", text: t("outcomeReady", { count: ready }) });
  for (const a of review.actions) {
    if (a.ready) continue;
    const name = revealHidden(a.action);
    if (!a.hostApproved) lines.push({ id: `${a.action}:host`, text: t("outcomeHostWaits", { name, host: revealHidden(a.host) }) });
    for (const k of a.keys) {
      if (!k.granted) lines.push({ id: `${a.action}:grant:${k.name}`, text: t("outcomeKeyWaits", { name, key: revealHidden(k.name) }) });
      if (!k.stored) lines.push({ id: `${a.action}:stored:${k.name}`, text: t("outcomeKeyNotStored", { name, key: revealHidden(k.name) }) });
    }
    if (!a.definitionApproved) lines.push({ id: `${a.action}:review`, text: t("outcomeNeedsReview", { name }) });
  }
  if (lines.length === 0) return null;
  return (
    <ul className="space-y-1 text-sm text-muted-foreground">
      {lines.map((l) => (
        <li key={l.id}>{l.text}</li>
      ))}
    </ul>
  );
}

function FileText({ text, previous }: { text: string; previous?: string }) {
  const t = useTranslations("chat.skillAuthor.review");
  const lines = React.useMemo(() => (previous === undefined ? null : lineDiff(previous, text)), [previous, text]);
  return (
    <pre className="max-h-96 overflow-auto border-t bg-muted/30 p-2 font-mono text-xs leading-5 whitespace-pre-wrap break-all">
      {lines
        ? lines.map((l, i) => (
            <div
              key={i}
              data-diff={l.kind}
              title={l.kind === "add" ? t("lineAdded") : l.kind === "remove" ? t("lineRemoved") : undefined}
              className={cn("flex", l.kind === "add" && "bg-success/15", l.kind === "remove" && "bg-destructive/15")}
            >
              <span aria-hidden="true" className="w-4 shrink-0 select-none">
                {l.kind === "add" ? "+" : l.kind === "remove" ? "−" : " "}
              </span>
              <span className="min-w-0">{revealHidden(l.text.replace(/\r$/, ""))}</span>
            </div>
          ))
        : revealHidden(text)}
    </pre>
  );
}

/** Every proposed file, collapsed by default, with its full text; on an update, a diff and "Unchanged" rows. */
export function SkillFilesReview({ proposal, skillId, resolving = false }: { proposal: SkillProposal; skillId: string | null; resolving?: boolean }) {
  const t = useTranslations("chat.skillAuthor");
  const [open, setOpen] = React.useState<Record<string, boolean>>({});
  const isUpdate = proposal.kind === "update";
  const found = usePreviousFiles(skillId, proposal.files.map((f) => f.path), isUpdate);
  // The skill's id is still being looked up: the comparison is not unavailable yet.
  const previous: PreviousVersion = resolving && !skillId ? { status: "loading", files: {} } : found;
  if (proposal.files.length === 0 && proposal.deletePaths.length === 0) return null;
  return (
    <div className="space-y-1.5">
      <Label>{t("files")}</Label>
      {isUpdate && previous.status === "loading" && <p role="status" className="text-xs text-muted-foreground">{t("review.loadingPrevious")}</p>}
      {isUpdate && (previous.status === "failed" || previous.status === "unresolved") && <p className="rounded-md border px-3 py-2 text-xs">{t("review.noComparison")}</p>}
      <ul className="divide-y rounded-md border text-sm">
        {proposal.files.map((f, index) => {
          const key = `${index}:${f.path}`;
          const prev = previous.status === "loaded" ? previous.files[normalizeSkillPath(f.path)] : undefined;
          const unchanged = prev?.state === "existing" && prev.content === f.content;
          const lineCount = f.content === "" ? 0 : f.content.split("\n").length;
          const name = revealHidden(f.path);
          if (unchanged) {
            return (
              <li key={key} className="flex items-center justify-between gap-3 px-3 py-1.5 text-muted-foreground">
                <code className="min-w-0 break-all">{name}</code>
                <span className="shrink-0 text-xs">{t("review.unchanged")}</span>
              </li>
            );
          }
          const expanded = !!open[key];
          return (
            <li key={key}>
              <button
                type="button"
                aria-expanded={expanded}
                aria-label={`${name}, ${t("review.lines", { count: lineCount })}`}
                className="flex w-full items-start gap-2 px-3 py-1.5 text-left hover:bg-muted/50"
                onClick={() => setOpen((o) => ({ ...o, [key]: !o[key] }))}
              >
                {expanded ? <ChevronDown aria-hidden="true" className="mt-0.5 size-4 shrink-0" /> : <ChevronRight aria-hidden="true" className="mt-0.5 size-4 shrink-0" />}
                <code className="min-w-0 flex-1 break-all">{name}</code>
                {prev?.state === "new" && <span className="shrink-0 text-xs text-muted-foreground">{t("review.newFile")}</span>}
                <span className="shrink-0 text-xs text-muted-foreground">{t("review.lines", { count: lineCount })}</span>
              </button>
              {expanded && <FileText text={f.content} previous={prev?.state === "existing" && prev.content !== null ? prev.content : undefined} />}
            </li>
          );
        })}
        {proposal.deletePaths.map((p) => (
          <li key={`del-${p}`} className="flex items-center justify-between gap-3 px-3 py-1.5 text-muted-foreground">
            <code className="min-w-0 break-all line-through">{revealHidden(p)}</code>
            <span className="shrink-0 text-xs">{t("removed")}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
