import { describe, expect, it } from "vitest";

import { DAY, WEEK, monday, report, type Source } from "./adoption";

const end = monday(new Date("2026-12-13T23:59:59Z"));
const ago = (days: number) => new Date(end - days * DAY).toISOString();
const account = (id: number) => ({
  id,
  name: "Person " + id,
  team: "t",
  createdAt: ago(100),
});
function day(
  user: number,
  n: number,
  project = "a",
  agent = "A",
  features = ["chat"],
) {
  return {
    user,
    createdAt: ago(n),
    project,
    label: JSON.stringify([agent, ...features]),
  };
}
function sample(overrides: Partial<Source> = {}): Source {
  return {
    end,
    start: end - 12 * WEEK,
    proxy: false,
    accounts: [account(1), account(2), account(3), account(4)],
    roles: [],
    teams: [{ id: "t", name: "Team" }],
    projects: ["a", "b", "c"].map((id) => ({ id, name: id })),
    agents: ["A", "B"].map((id) => ({ id, name: id })),
    days: [],
    ...overrides,
  };
}

describe("four-week journey", () => {
  it("uses UTC Mondays, excludes the current week and keeps the two periods disjoint", () => {
    expect(new Date(end).toISOString()).toBe("2026-12-07T00:00:00.000Z");
    const { all } = report(
      sample({
        days: [day(1, 28), day(2, 29), day(3, 56), day(4, 0), day(4, 57)],
      }),
    );
    expect(all.series).toHaveLength(8);
    expect(all.current.totals.active).toBe(1);
    expect(all.previous.totals.active).toBe(2);
    expect(all.change("active")).toBe(-0.25);
  });
  it("deduplicates days and makes every milestone cumulative, including power users", () => {
    const full = [1, 2, 3, 8, 9, 10, 15, 16, 17, 22, 23, 24];
    const { users, all, groups } = report(
      sample({
        days: [
          ...full.map((n) => day(1, n)),
          day(1, 1, "b", "B", ["chat", "file", "tool"]),
          day(1, 1),
          ...full.map((n) => day(2, n)),
          day(3, 2),
          day(3, 9),
        ],
      }),
    );
    expect(all.current.totals).toEqual({
      active: 3,
      returned: 3,
      regular: 2,
      power: 1,
    });
    expect(groups[0].current.totals).toEqual(all.current.totals);
    expect(users.map((u) => u.stage)).toEqual([
      "power",
      "regular",
      "returning",
      "unobserved",
    ]);
    expect(users[0].days).toBe(12);
    expect(users[0].weeks).toEqual([3, 3, 3, 3]);
  });
  it("counts returns inside projects and agents and deduplicates the headline", () => {
    const { projects, agents, all } = report(
      sample({
        days: [
          day(1, 1),
          day(1, 8, "b", "B"),
          day(2, 1),
          day(2, 8),
          day(2, 1, "b", "B"),
          day(2, 8, "b", "B"),
        ],
      }),
    );
    expect(all.current.totals.returned).toBe(2);
    expect(projects.rows.map((r) => r.repeat)).toEqual([1, 1, 0]);
    expect(projects.returned).toBe(1);
    expect(agents.returned).toBe(1);
    expect(projects.active).toBe(2);
  });
  it("joins from current internal accounts, honors role precedence and compares matched cohorts", () => {
    const accounts = [
      account(1),
      { ...account(2), type: "api" },
      { ...account(3), role: "x" },
      { ...account(4), type: "external", role: "i", createdAt: ago(30) },
      { ...account(5), createdAt: ago(24) },
    ];
    const { all } = report(
      sample({
        accounts,
        roles: [
          { id: "x", name: "external" },
          { id: "i", name: "staff" },
        ],
        days: accounts.map((a) => day(a.id, 1)),
      }),
    );
    expect(all.current.size).toBe(2);
    expect(all.current.totals.active).toBe(2);
    expect(all.matched.size).toBe(1);
    expect(all.change("active")).toBe(1);
  });
  it("distinguishes risk from inactivity and first observation from never used", () => {
    const { users } = report(
      sample({
        days: [
          day(1, 30),
          day(1, 40),
          day(1, 50),
          day(1, 1),
          day(2, 30),
          day(3, 1),
        ],
      }),
    );
    expect(users.map((u) => u.stage)).toEqual([
      "risk",
      "inactive",
      "exploring",
      "unobserved",
    ]);
  });
  it("keeps unavailable comparisons, projects and capabilities out of historical estimates", () => {
    const data = report(
      sample({
        proxy: true,
        start: end - WEEK,
        days: [{ ...day(1, 1), label: "A" }],
      }),
    );
    expect(data.all.current.full).toBe(false);
    expect(data.all.current.value("power")).toBeNull();
    expect(data.all.change("active")).toBeNull();
    expect(data.projects.active).toBe(0);
    expect(data.agents.active).toBe(1);
    expect(
      report(sample({ start: null })).all.current.value("active"),
    ).toBeNull();
  });
});
