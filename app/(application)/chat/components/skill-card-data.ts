/**
 * Pure helpers for the skill-authoring card: which tool parts it owns, what
 * the model proposed, what the tool returned, and the decision the card
 * sends back inside the approval response (the backend's
 * src/exulu/skills/decisions.ts is the other half of this contract).
 */
import type { DynamicToolUIPart } from "ai";

import type { Agent } from "@/types/models/agent";

import type { RbacGrant, RightsMode } from "./memory-card-data";

export const SKILL_TOOL_PART_TYPES = { create: "tool-skill_create", update: "tool-skill_update" } as const;
export type SkillKind = keyof typeof SKILL_TOOL_PART_TYPES;

export type SkillDecision =
  | { v: 1; kind: "create"; name: string; description: string; rights_mode: RightsMode; rbac?: { users?: RbacGrant[]; roles?: RbacGrant[]; teams?: RbacGrant[] }; enableOnAgent?: boolean }
  | { v: 1; kind: "update"; label?: string; description?: string; enableOnAgent?: boolean };

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

export function skillKind(part: { type?: string } | null | undefined): SkillKind | null {
  const type = part?.type;
  for (const kind of Object.keys(SKILL_TOOL_PART_TYPES) as SkillKind[]) {
    if (SKILL_TOOL_PART_TYPES[kind] === type) return kind;
  }
  return null;
}
export const isSkillToolPart = (part: { type?: string } | null | undefined): boolean => skillKind(part) !== null;
export const encodeSkillDecision = (decision: SkillDecision): string => JSON.stringify(decision);

export type SkillProposal = {
  kind: SkillKind;
  /** create: the proposed name; update: the referenced skill (name or id). */
  name: string;
  description: string;
  files: Array<{ path: string; bytes: number; content: string }>;
  deletePaths: string[];
  label: string;
};

export function skillProposalFromPart(part: DynamicToolUIPart | Record<string, unknown>): SkillProposal | null {
  const kind = skillKind(part as { type?: string });
  const input = (part as { input?: unknown }).input;
  if (!kind || !isRecord(input)) return null;
  const str = (k: string) => (typeof input[k] === "string" ? (input[k] as string) : "");
  const files = Array.isArray(input.files)
    ? (input.files as unknown[]).filter(isRecord).map((f) => {
        const content = typeof f.content === "string" ? f.content : "";
        return { path: String(f.path ?? ""), bytes: new TextEncoder().encode(content).length, content };
      })
    : [];
  const deletePaths = Array.isArray(input.deletePaths) ? (input.deletePaths as unknown[]).filter((p): p is string => typeof p === "string") : [];
  return { kind, name: kind === "create" ? str("name") : str("skill"), description: str("description"), files, deletePaths, label: str("label") };
}

/**
 * What the backend's skillRequestReview query returns (and what a save puts in
 * the tool output as `requests`): per action the host, the key states and
 * whether it is ready, plus what this person may approve and what still waits.
 * Names and states only; a key value never travels here.
 */
export type RequestReview = {
  actions: Array<{
    action: string;
    /** The author's description and the URL's path as written; an older server sends neither. */
    description?: string;
    path?: string;
    fingerprint?: string;
    /** A POST declared read-only; an older server omits it (then: POST and not changesData). */
    declaredReadOnly?: boolean;
    method: string;
    host: string;
    changesData: boolean;
    hostApproved: boolean;
    definitionApproved: boolean;
    keys: Array<{ name: string; granted: boolean; stored: boolean }>;
    ready: boolean;
  }>;
  approver: { hosts: boolean; keys: boolean };
  waiting: { hosts: string[]; keys: string[] };
};

export type DiffLine = { kind: "same" | "add" | "remove"; text: string };

/** A plain line diff (longest common subsequence). Past ~4M cells it falls back to remove-all, add-all. */
export function lineDiff(before: string, after: string): DiffLine[] {
  const a = before.split("\n");
  const b = after.split("\n");
  if (a.length * b.length > 4_000_000) return [...a.map((text) => ({ kind: "remove" as const, text })), ...b.map((text) => ({ kind: "add" as const, text }))];
  const lcs: number[][] = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) lcs[i][j] = a[i] === b[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
  const out: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) out.push({ kind: "same", text: a[i++] }), j++;
    else if (lcs[i + 1][j] >= lcs[i][j + 1]) out.push({ kind: "remove", text: a[i++] });
    else out.push({ kind: "add", text: b[j++] });
  }
  while (i < a.length) out.push({ kind: "remove", text: a[i++] });
  while (j < b.length) out.push({ kind: "add", text: b[j++] });
  return out;
}

export type SkillResolvedState =
  | { status: "pending" }
  | { status: "working" }
  | { status: "declined" }
  | { status: "created" | "updated"; skillId: string; name: string; version: number; rights_mode: RightsMode; enableOnAgent: boolean; requests?: RequestReview }
  | { status: "no_access"; skill: string }
  | { status: "error"; message: string };

export function skillResolvedState(part: DynamicToolUIPart | Record<string, unknown>): SkillResolvedState {
  const p = part as Record<string, unknown>;
  const approval = isRecord(p.approval) ? p.approval : undefined;
  if (p.state === "approval-requested") return { status: "pending" };
  if (p.state === "approval-responded" || p.state === "input-available" || p.state === "input-streaming") {
    if (approval && approval.approved === false) return { status: "declined" };
    return { status: "working" };
  }
  if (p.state === "output-denied") return { status: "declined" };
  if (p.state === "output-error") return { status: "error", message: String(p.errorText ?? "") };
  const output = isRecord(p.output) ? p.output : undefined;
  if (!output) return approval && approval.approved === false ? { status: "declined" } : { status: "working" };
  switch (output.type) {
    case "skill_created":
    case "skill_updated":
      return {
        status: output.type === "skill_created" ? "created" : "updated",
        skillId: String(output.skillId ?? ""),
        name: String(output.name ?? ""),
        version: Number(output.version ?? 1),
        rights_mode: (output.rights_mode as RightsMode) ?? "private",
        enableOnAgent: output.enableOnAgent === true,
        ...(isRecord(output.requests) ? { requests: output.requests as unknown as RequestReview } : {}),
      };
    case "skill_no_access":
      return { status: "no_access", skill: String(output.skill ?? "") };
    default:
      return { status: "error", message: String(output.result ?? "") };
  }
}

/** The agent's skills as the chat holds them: the column is JSON and may arrive stringified. */
export function agentSkillRefs(agent: Pick<Agent, "skills">): Array<{ id: string; name: string }> {
  const raw: unknown = (agent as { skills?: unknown }).skills;
  let list: unknown = raw;
  if (typeof raw === "string") {
    try {
      list = JSON.parse(raw);
    } catch {
      list = [];
    }
  }
  return Array.isArray(list) ? list.filter(isRecord).map((s) => ({ id: String(s.id ?? ""), name: String(s.name ?? "") })).filter((s) => s.id) : [];
}

/**
 * A client-side read of the agent's write rights, good enough to decide
 * whether to offer "enable on this agent": the server re-checks on write.
 */
export function canEditAgent(
  agent: Pick<Agent, "rights_mode" | "RBAC"> & { created_by?: number | string | null },
  user: { id?: number; super_admin?: boolean; role?: { id?: string } | null; team?: { id?: string } | null } | null | undefined,
): boolean {
  if (!user?.id) return false;
  if (user.super_admin) return true;
  if (agent.created_by != null && String(agent.created_by) === String(user.id)) return true;
  if (agent.rights_mode === "public") return true;
  const rbac = agent.RBAC;
  if (!rbac) return false;
  if (agent.rights_mode === "users") return (rbac.users ?? []).some((u) => String(u.id) === String(user.id) && u.rights === "write");
  if (agent.rights_mode === "roles") return !!user.role?.id && (rbac.roles ?? []).some((r) => r.id === user.role?.id && r.rights === "write");
  if (agent.rights_mode === "teams") return !!user.team?.id && (rbac.teams ?? []).some((t) => t.id === user.team?.id && t.rights === "write");
  return false;
}
