/**
 * Where a Sidekick resource lives in the app: the target of a change card's
 * jump button. Each path is a route under app/(application)/ (agents/edit/[id],
 * skills/[skillId], data/[ctx], workflows/[id], evals/[id]). An eval run has
 * no page of its own: it opens its test set, whose results tab is the
 * default, so it needs `evalSetId`.
 */

const ROUTES: Record<string, string> = {
  agent: "/agents/edit/",
  skill: "/skills/",
  context: "/data/",
  routine: "/workflows/",
  eval_set: "/evals/",
};

export const resourceHref = (r: { type: string; id: string; evalSetId?: string }): string | null => {
  if (r.type === "eval_run") {
    return r.id && r.evalSetId ? `${ROUTES.eval_set}${encodeURIComponent(r.evalSetId)}` : null;
  }
  const base = Object.hasOwn(ROUTES, r.type) ? ROUTES[r.type] : undefined;
  if (!base || !r.id) return null;
  return `${base}${encodeURIComponent(r.id)}`;
};
