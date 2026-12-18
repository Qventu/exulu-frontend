import { isExternalUser } from "@/lib/rights";

export const DAY = 86_400_000;
export const WEEK = 7 * DAY;
export const PERIOD = 4 * WEEK;
export const TREND_WEEKS = 11;
export const milestones = ["active", "returned", "regular", "power"] as const;
export type Metric = (typeof milestones)[number];
export type Entity = { id: string; name: string };
export type Account = {
  id: string | number;
  name?: string;
  firstname?: string;
  lastname?: string;
  email?: string;
  type?: string;
  role?: string;
  team?: string;
  createdAt: string;
};
export type Observation = {
  user: number;
  project?: string;
  label: string;
  createdAt: string;
};
export type Source = {
  accounts: Account[];
  roles: Entity[];
  teams: Entity[];
  projects: Entity[];
  agents: Entity[];
  days: Observation[];
  start: number | null;
  end: number;
  proxy: boolean;
};

export function monday(now = new Date()) {
  return Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate() - ((now.getUTCDay() + 6) % 7),
  );
}

export const rate = (count: number, size: number) =>
  size ? count / size : null;
export const byName = (a: Entity, b: Entity) => a.name.localeCompare(b.name);
type Activity = {
  date: number;
  agent: string;
  features: string[];
  project?: string;
};
type Person = Entity & { team: string; joined: number; activity: Activity[] };
type Member = Pick<Person, "team" | "joined">;
type GroupMember = Member & {
  measure: (end: number) => { count: number; power: boolean };
};
export const stages = [
  "unobserved",
  "inactive",
  "exploring",
  "risk",
  "returning",
  "regular",
  "power",
] as const;
export type Stage = (typeof stages)[number];

function participation(activity: Activity[], end: number) {
  const weeks = [0, 0, 0, 0];
  const days = new Set<number>();
  const features = new Set<string>();
  const agents = new Map<string, Set<number>>();
  for (const { date, agent, features: used } of activity) {
    if (date < end - PERIOD || date >= end) continue;
    if (!days.has(date)) weeks[Math.floor((date - end + PERIOD) / WEEK)]++;
    days.add(date);
    used.forEach((f) => features.add(f));
    if (!agents.has(agent)) agents.set(agent, new Set());
    agents.get(agent)!.add(date);
  }
  const count = weeks.filter(Boolean).length;
  return {
    weeks,
    days: days.size,
    features,
    agents,
    count,
    power: count === 4 && days.size >= 12 && features.size >= 3,
  };
}

function classify(
  current: ReturnType<typeof participation>,
  before: number | null,
): Stage {
  if (current.power) return "power";
  if (current.count >= 3) return "regular";
  if (current.count === 2) return "returning";
  if (current.count === 1) return before && before >= 3 ? "risk" : "exploring";
  return before ? "inactive" : "unobserved";
}

function snapshot(
  people: GroupMember[],
  end: number,
  start: number | null,
  proxy: boolean,
) {
  // A full four weeks of membership is required even for the first stop.
  const eligible = people.filter((p) => p.joined <= end - PERIOD);
  const known = start !== null && start < end;
  const full = known && start <= end - PERIOD;
  const totals = { active: 0, returned: 0, regular: 0, power: 0 };
  for (const person of eligible) {
    const { count, power } = person.measure(end);
    if (count) totals.active++;
    if (count >= 2) totals.returned++;
    if (count >= 3) totals.regular++;
    if (power) totals.power++;
  }
  const size = eligible.length;
  function value(metric: Metric) {
    if (!known || !size || (proxy && metric === "power")) return null;
    return totals[metric];
  }
  function share(metric: Metric) {
    const count = value(metric);
    return count === null ? null : rate(count, size);
  }
  return { end, size, full, value, share, totals };
}
export type Snapshot = ReturnType<typeof snapshot>;

// The metric being explored is independent of the team's position. -1 is
// base camp, including when there is no eligible population or observation.
export function reachedStop(current: Snapshot) {
  let stop = -1;
  for (const [i, metric] of milestones.entries()) {
    if ((current.share(metric) ?? 0) < 0.5) break;
    stop = i;
  }
  return stop;
}

function groupReport(
  entity: Entity,
  people: GroupMember[],
  { end, start, proxy }: Pick<Source, "end" | "start" | "proxy">,
) {
  const series = Array.from({ length: 8 }, (_, i) =>
    snapshot(people, end - (7 - i) * WEEK, start, proxy),
  );
  const current = series[7];
  const previous = series[3];
  // Comparisons use the same set of people. New accounts cannot distort a change.
  const matched =
    current.size === previous.size
      ? current
      : snapshot(
          people.filter((p) => p.joined <= end - 2 * PERIOD),
          end,
          start,
          proxy,
        );
  function change(metric: Metric) {
    const a = previous.share(metric),
      b = matched.share(metric);
    return !previous.full || a === null || b === null ? null : b - a;
  }
  return { ...entity, current, previous, matched, series, change };
}
export type GroupReport = ReturnType<typeof groupReport>;

function aggregateGroups(
  roster: GroupMember[],
  teams: Map<string, Entity>,
  source: Pick<Source, "end" | "start" | "proxy">,
) {
  const all = groupReport({ id: "", name: "" }, roster, source);
  const grouped = new Map<string, GroupMember[]>();
  for (const p of roster) {
    if (!grouped.has(p.team)) grouped.set(p.team, []);
    grouped.get(p.team)!.push(p);
  }
  const groups = Array.from(grouped, ([id, members]) =>
    groupReport({ id, name: teams.get(id)?.name ?? "" }, members, source),
  ).sort(byName);
  return { all, groups };
}

// The old counters identify active weeks only. Keep this series out of
// individual profiles, project/agent attribution, follow-ups and Power users.
export function historicalGroups(
  data: Report,
  start: number,
  weeks: Set<string>[],
) {
  if (!data.users.some(({ id }) => weeks.some((ids) => ids.has(id)))) return;
  const roster: GroupMember[] = data.users.map(({ id }) => ({
    ...data.members.get(id)!,
    measure(end) {
      const until = weeks.length - (data.end - end) / WEEK;
      let count = 0;
      for (let i = until - 4; i < until; i++) {
        if (weeks[i].has(id)) count++;
      }
      return { count, power: false };
    },
  }));
  return aggregateGroups(roster, new Map(data.groups.map((g) => [g.id, g])), {
    start,
    end: data.end,
    proxy: true,
  });
}

export function weeklyCounts(members: Map<string, Member>, ids: Set<string>) {
  const counts = new Map<string, number>();
  for (const id of ids) {
    const member = members.get(id);
    if (!member) continue;
    for (const scope of ["", member.team]) {
      counts.set(scope, (counts.get(scope) ?? 0) + 1);
    }
  }
  return counts;
}

function resourceReports(
  resources: Entity[],
  people: Person[],
  key: "agent" | "project",
  end: number,
) {
  // The same person can return to multiple projects. Evaluate each pair
  // separately before deduplicating contributors across the workspace.
  const index = new Map<string, Map<Person, Activity[]>>();
  for (const person of people)
    for (const day of person.activity) {
      const id = day[key];
      if (!id || day.date < end - 2 * PERIOD || day.date >= end) continue;
      if (!index.has(id)) index.set(id, new Map());
      const members = index.get(id)!;
      if (!members.has(person)) members.set(person, []);
      members.get(person)!.push(day);
    }
  const active = new Set<string>(),
    returned = new Set<string>();
  const rows = resources
    .map((resource) => {
      const contributors: (Entity & ReturnType<typeof participation>)[] = [];
      let prior = 0,
        priorReturned = 0,
        repeat = 0;
      for (const [person, activity] of index.get(resource.id) ?? []) {
        const current = participation(activity, end);
        if (person.joined <= end - 2 * PERIOD) {
          const previous = participation(activity, end - PERIOD);
          if (previous.count) prior++;
          if (previous.count >= 2) priorReturned++;
        }
        if (!current.count) continue;
        contributors.push({ id: person.id, name: person.name, ...current });
        active.add(person.id);
        if (current.count >= 2) {
          repeat++;
          returned.add(person.id);
        }
      }
      return { ...resource, contributors, repeat, prior, priorReturned };
    })
    .sort(byName);
  return { rows, active: active.size, returned: returned.size };
}
export type Resource = ReturnType<typeof resourceReports>["rows"][number];

export function report(source: Source) {
  const { end, start, proxy } = source;
  const roles = new Map(source.roles.map((r) => [r.id, r]));
  const teams = new Map(source.teams.map((t) => [t.id, t]));
  const members = new Map<string, Member>();
  const people = new Map<string, Person>();
  for (const a of source.accounts) {
    if (
      a.type === "api" ||
      isExternalUser({ type: a.type, role: roles.get(a.role ?? "") })
    )
      continue;
    const id = String(a.id);
    const joined = Date.parse(a.createdAt);
    if (!Number.isFinite(joined)) throw new Error("Missing membership date");
    const team = teams.has(a.team ?? "") ? a.team! : "unassigned";
    // The separate "this week" count includes new colleagues, too.
    members.set(id, { team, joined });
    if (joined > end - PERIOD) continue;
    const name =
      [a.firstname, a.lastname].filter(Boolean).join(" ") ||
      a.name ||
      a.email ||
      id;
    people.set(id, {
      id,
      name,
      joined,
      team,
      activity: [],
    });
  }
  for (const day of source.days) {
    const person = people.get(String(day.user));
    if (!person) continue;
    const date = Date.parse(day.createdAt);
    if (!Number.isFinite(date)) throw new Error("Missing activity date");
    if (date >= end || date < end - TREND_WEEKS * WEEK) continue;
    const [agent, ...features]: string[] = proxy
      ? [day.label]
      : JSON.parse(day.label);
    person.activity.push({
      date,
      agent,
      features,
      project: proxy ? undefined : day.project,
    });
  }
  const roster = Array.from(people.values()).sort(byName);
  const { all, groups } = aggregateGroups(
    roster.map(({ joined, team, activity }) => ({
      joined,
      team,
      measure: (until) => participation(activity, until),
    })),
    teams,
    source,
  );
  const users = roster.map((p) => {
    const current = participation(p.activity, end);
    const previous =
      all.previous.full && p.joined <= end - 2 * PERIOD
        ? participation(p.activity, end - PERIOD).count
        : null;
    return {
      id: p.id,
      name: p.name,
      team: p.team,
      ...current,
      previous,
      stage: classify(current, previous),
    };
  });
  return {
    all,
    groups,
    members,
    users,
    start,
    end,
    proxy,
    projects: resourceReports(source.projects, roster, "project", end),
    agents: resourceReports(source.agents, roster, "agent", end),
  };
}
export type Report = ReturnType<typeof report>;
export type Participant = Report["users"][number];
