/**
 * Where a Sidekick resource lives in the app: the target of a change card's
 * jump button. Each path is a route under app/(application)/ (agents/edit/[id],
 * skills/[skillId], data/[ctx], workflows/[id], evals/[id]). Only agents are
 * changed by the Sidekick in this release; the rest are ready for later tools.
 */

const ROUTES: Record<string, string> = {
  agent: "/agents/edit/",
  skill: "/skills/",
  context: "/data/",
  routine: "/workflows/",
  eval_set: "/evals/",
};

export const resourceHref = (r: { type: string; id: string }): string | null => {
  const base = Object.hasOwn(ROUTES, r.type) ? ROUTES[r.type] : undefined;
  if (!base || !r.id) return null;
  return `${base}${encodeURIComponent(r.id)}`;
};
