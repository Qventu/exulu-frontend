"use client";

/**
 * The review half of the skill card. Approving the card is the review of what
 * a skill connects to, so this shows in plain words which service addresses
 * its request actions call (reads or changes data), which stored keys they
 * use, what this person's own approval will and will not do, and the full text
 * of every file (a line diff against the previous version on an update).
 *
 * The action list comes from the backend's skillRequestReview query, not from
 * parsing actions.yaml here: the server is the one that decides host and key
 * states, and no YAML parser is a frontend dependency.
 */

import { useQuery } from "@apollo/client";
import { ChevronDown, ChevronRight } from "@/components/icons";
import { useTranslations } from "next-intl";
import * as React from "react";

import { Label } from "@/components/ui/label";
import { skillsApi } from "@/lib/api/skills";
import { cn } from "@/lib/utils";

import { SKILL_REQUEST_REVIEW } from "../queries";
import { lineDiff, type RequestReview, type SkillProposal } from "./skill-card-data";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ACTIONS_FILE = "actions.yaml";

/** The skill an update refers to: its id as given, or looked up by name among the agent's skills. */
export function resolveSkillId(reference: string, agentSkills: Array<{ id: string; name: string }>): string | null {
  if (UUID.test(reference)) return reference;
  const wanted = reference.trim().toLowerCase();
  return agentSkills.find((s) => s.name.trim().toLowerCase() === wanted)?.id ?? null;
}

/** The backend's review of the proposed request actions; skipped unless `enabled` and there is something to review. */
export function useSkillRequestReview(proposal: SkillProposal | null, skillId: string | null, enabled: boolean) {
  const actionsYaml = proposal?.files.find((f) => f.path === ACTIONS_FILE)?.content;
  const relevant = enabled && !!proposal && (actionsYaml !== undefined || (proposal.kind === "update" && !!skillId));
  const { data, error } = useQuery<{ skillRequestReview: RequestReview | null }>(SKILL_REQUEST_REVIEW, {
    skip: !relevant,
    fetchPolicy: "network-only",
    variables: { ...(skillId && proposal?.kind === "update" ? { skillId } : {}), ...(actionsYaml !== undefined ? { actionsYaml } : {}) },
  });
  return { review: relevant ? (data?.skillRequestReview ?? null) : null, failed: relevant && !!error };
}

type Previous = { state: "new" } | { state: "existing"; content: string | null };

/** The previous version's text of each proposed file: one tree call, then one file call per proposed file. */
function usePreviousFiles(skillId: string | null, paths: string[], enabled: boolean): Record<string, Previous> {
  const [previous, setPrevious] = React.useState<Record<string, Previous>>({});
  const wanted = paths.join("\n");
  React.useEffect(() => {
    if (!enabled || !skillId) return;
    let cancelled = false;
    (async () => {
      try {
        const tree = (await skillsApi.files(skillId)) as { tree?: unknown };
        const nodes: Array<{ path: string; key: string }> = [];
        const walk = (n: unknown) => {
          const node = n as { type?: string; path?: string; key?: string; children?: unknown[] };
          if (node?.type === "file" && node.path && node.key) nodes.push({ path: node.path.replace(/^\//, ""), key: node.key });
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
        if (!cancelled) setPrevious(Object.fromEntries(entries));
      } catch {
        // The previous version is context, not a gate: without it the full text is shown.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [enabled, skillId, wanted]);
  return previous;
}

const hostRows = (review: RequestReview) => {
  const seen = new Map<string, boolean>();
  for (const a of review.actions) seen.set(a.host, (seen.get(a.host) ?? true) && a.hostApproved);
  return [...seen].map(([host, approved]) => ({ host, approved }));
};

const keyRows = (review: RequestReview) => {
  const seen = new Map<string, { granted: boolean; stored: boolean }>();
  for (const a of review.actions) {
    for (const k of a.keys) {
      const prev = seen.get(k.name);
      seen.set(k.name, { granted: (prev?.granted ?? true) && k.granted, stored: (prev?.stored ?? true) && k.stored });
    }
  }
  return [...seen].map(([name, state]) => ({ name, ...state }));
};

export function RequestConnections({ review }: { review: RequestReview }) {
  const t = useTranslations("chat.skillAuthor.review");
  const hosts = hostRows(review);
  const keys = keyRows(review);
  return (
    <div className="space-y-3 rounded-md border p-3 text-sm">
      <p className="font-medium">{t("connectsTo")}</p>
      <ul className="space-y-1.5">
        {review.actions.map((a) => (
          <li key={a.action}>
            <span>{t(a.changesData ? "actionChanges" : "actionReads", { name: a.action, host: a.host })}</span>
            {a.method === "POST" && !a.changesData && <p className="text-xs text-muted-foreground">{t("declaredReadOnly")}</p>}
          </li>
        ))}
      </ul>
      <div className="space-y-1">
        <p className="text-xs font-medium text-muted-foreground">{t("addresses")}</p>
        <ul aria-label={t("addresses")} className="space-y-1">
          {hosts.map((h) => (
            <li key={h.host} className="flex flex-wrap items-center gap-x-2">
              <code className="break-all">{h.host}</code>
              <span className={cn("text-xs", h.approved ? "text-muted-foreground" : "font-medium")}>{h.approved ? t("hostApproved") : t("hostNew")}</span>
            </li>
          ))}
        </ul>
      </div>
      {keys.length > 0 && (
        <div className="space-y-1">
          <p className="text-xs font-medium text-muted-foreground">{t("keys")}</p>
          <ul aria-label={t("keys")} className="space-y-1">
            {keys.map((k) => (
              <li key={k.name} className="flex flex-wrap items-center gap-x-2">
                <code className="break-all">{k.name}</code>
                <span className="text-xs text-muted-foreground">
                  {[k.granted && k.stored ? t("keyReady") : null, !k.granted ? (review.approver.keys ? t("keyWillBeGranted") : t("keyNeedsManager")) : null, !k.stored ? t("keyNotStored") : null]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/** What this person's approval does, from the server's read of their rights. */
export function ApprovalLine({ approver }: { approver: RequestReview["approver"] }) {
  const t = useTranslations("chat.skillAuthor.review");
  return <p className="text-sm text-muted-foreground">{approver.hosts ? t("approvesAll") : approver.keys ? t("approvesKeys") : t("approvesSkillOnly")}</p>;
}

/** After the save: what is ready and what waits for whom. */
export function RequestOutcome({ review }: { review: RequestReview }) {
  const t = useTranslations("chat.skillAuthor.review");
  const ready = review.actions.filter((a) => a.ready).length;
  const notStored = [...new Set(review.actions.flatMap((a) => a.keys.filter((k) => !k.stored).map((k) => k.name)))];
  const lines = [
    ...(ready > 0 ? [t("outcomeReady", { count: ready })] : []),
    ...review.waiting.hosts.map((host) => t("outcomeHostWaits", { host })),
    ...review.waiting.keys.map((key) => t("outcomeKeyWaits", { key })),
    ...notStored.map((key) => t("outcomeKeyNotStored", { key })),
  ];
  if (lines.length === 0) return null;
  return (
    <ul className="space-y-1 text-sm text-muted-foreground">
      {lines.map((l) => (
        <li key={l}>{l}</li>
      ))}
    </ul>
  );
}

function FileText({ text, previous }: { text: string; previous?: string }) {
  const t = useTranslations("chat.skillAuthor.review");
  const lines = previous === undefined ? null : lineDiff(previous, text);
  return (
    <pre className="max-h-96 overflow-auto border-t bg-muted/30 p-2 font-mono text-xs leading-5">
      {lines
        ? lines.map((l, i) => (
            <div
              key={i}
              data-diff={l.kind}
              title={l.kind === "add" ? t("lineAdded") : l.kind === "remove" ? t("lineRemoved") : undefined}
              className={cn("flex whitespace-pre-wrap break-all", l.kind === "add" && "bg-success/15", l.kind === "remove" && "bg-destructive/15")}
            >
              <span aria-hidden="true" className="w-4 shrink-0 select-none">
                {l.kind === "add" ? "+" : l.kind === "remove" ? "−" : " "}
              </span>
              <span>{l.text}</span>
            </div>
          ))
        : text}
    </pre>
  );
}

/** Every proposed file, collapsed by default, with its full text; on an update, a diff and "Unchanged" rows. */
export function SkillFilesReview({ proposal, skillId }: { proposal: SkillProposal; skillId: string | null }) {
  const t = useTranslations("chat.skillAuthor");
  const [open, setOpen] = React.useState<Record<string, boolean>>({});
  const previous = usePreviousFiles(skillId, proposal.files.map((f) => f.path), proposal.kind === "update");
  if (proposal.files.length === 0 && proposal.deletePaths.length === 0) return null;
  return (
    <div className="space-y-1.5">
      <Label>{t("files")}</Label>
      <ul className="divide-y rounded-md border text-sm">
        {proposal.files.map((f) => {
          const prev = previous[f.path];
          const unchanged = prev?.state === "existing" && prev.content === f.content;
          const lineCount = f.content === "" ? 0 : f.content.split("\n").length;
          if (unchanged) {
            return (
              <li key={f.path} className="flex items-center justify-between gap-3 px-3 py-1.5 text-muted-foreground">
                <code className="truncate">{f.path}</code>
                <span className="shrink-0 text-xs">{t("review.unchanged")}</span>
              </li>
            );
          }
          const expanded = !!open[f.path];
          return (
            <li key={f.path}>
              <button
                type="button"
                aria-expanded={expanded}
                aria-label={`${f.path}, ${t("review.lines", { count: lineCount })}`}
                className="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-muted/50"
                onClick={() => setOpen((o) => ({ ...o, [f.path]: !o[f.path] }))}
              >
                {expanded ? <ChevronDown aria-hidden="true" className="size-4 shrink-0" /> : <ChevronRight aria-hidden="true" className="size-4 shrink-0" />}
                <code className="min-w-0 flex-1 truncate">{f.path}</code>
                {prev?.state === "new" && <span className="shrink-0 text-xs text-muted-foreground">{t("review.newFile")}</span>}
                <span className="shrink-0 text-xs text-muted-foreground">{t("review.lines", { count: lineCount })}</span>
              </button>
              {expanded && <FileText text={f.content} previous={prev?.state === "existing" && prev.content !== null ? prev.content : undefined} />}
            </li>
          );
        })}
        {proposal.deletePaths.map((p) => (
          <li key={`del-${p}`} className="flex items-center justify-between gap-3 px-3 py-1.5 text-muted-foreground">
            <code className="truncate line-through">{p}</code>
            <span className="shrink-0 text-xs">{t("removed")}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
