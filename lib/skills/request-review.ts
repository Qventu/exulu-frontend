/**
 * What the backend's skillRequestReview query returns (and what a save or an
 * approval puts in the tool output as `requests`): per action the host, the
 * key states and whether it is ready, plus what this person may approve and
 * what still waits. Names and states only; a key value never travels here.
 * One shape for every card that shows it, with one checked reader.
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

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const optText = (v: unknown): string | undefined => (typeof v === "string" ? v : undefined);

/**
 * The review, or null when the value is absent or not that shape. An action the
 * reader cannot make sense of makes the whole review null: dropping it would
 * hide something the person is about to approve.
 */
export function readRequestReview(v: unknown): RequestReview | null {
  if (!isRecord(v) || !Array.isArray(v.actions) || !isRecord(v.approver)) return null;
  const waiting = isRecord(v.waiting) ? v.waiting : {};
  const list = (x: unknown) => (Array.isArray(x) ? x.map(String) : []);
  const actions: RequestReview["actions"] = [];
  for (const a of v.actions) {
    if (!isRecord(a) || typeof a.action !== "string" || typeof a.method !== "string" || typeof a.host !== "string") return null;
    actions.push({
      action: a.action,
      ...(optText(a.description) !== undefined ? { description: optText(a.description) } : {}),
      ...(optText(a.path) !== undefined ? { path: optText(a.path) } : {}),
      ...(optText(a.fingerprint) !== undefined ? { fingerprint: optText(a.fingerprint) } : {}),
      ...(typeof a.declaredReadOnly === "boolean" ? { declaredReadOnly: a.declaredReadOnly } : {}),
      method: a.method,
      host: a.host,
      changesData: a.changesData === true,
      hostApproved: a.hostApproved === true,
      definitionApproved: a.definitionApproved === true,
      keys: (Array.isArray(a.keys) ? a.keys : []).filter(isRecord).map((k) => ({ name: String(k.name ?? ""), granted: k.granted === true, stored: k.stored === true })),
      ready: a.ready === true,
    });
  }
  return { actions, approver: { hosts: v.approver.hosts === true, keys: v.approver.keys === true }, waiting: { hosts: list(waiting.hosts), keys: list(waiting.keys) } };
}

/** Declared read-only: the server's flag, else (an older server) a POST that does not change data. */
export const isDeclaredReadOnly = (a: Pick<RequestReview["actions"][number], "declaredReadOnly" | "method" | "changesData">): boolean =>
  a.declaredReadOnly ?? (a.method === "POST" && !a.changesData);
