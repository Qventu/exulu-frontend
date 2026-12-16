import {
  ApolloClient,
  ApolloLink,
  InMemoryCache,
  Observable,
} from "@apollo/client";
import { describe, expect, it } from "vitest";
import { reachedStop, report, WEEK } from "./adoption";
import { fetchJourneyActivity } from "./use-journey-activity";

const end = Date.UTC(2026, 11, 14);
const ago = (weeks: number) => new Date(end - weeks * WEEK).toISOString();
function sample(start: number | null = null) {
  return report({
    start,
    end,
    proxy: false,
    days: [],
    roles: [],
    projects: [],
    agents: [],
    teams: [{ id: "t", name: "Team" }],
    accounts: [
      { id: 1, team: "t", createdAt: ago(20) },
      { id: 2, team: "t", createdAt: ago(20) },
      { id: 3, type: "api", createdAt: ago(20) },
      { id: 4, type: "external", createdAt: ago(20) },
      { id: 5, team: "t", createdAt: ago(1) },
      { id: 6, createdAt: ago(20) },
    ],
  });
}
function fixture(mode: "old" | "new" | "capped" | "error" = "old") {
  const calls: string[] = [];
  const ranges: unknown[] = [];
  const rows = ["1", "1", "3", "4", "5", "99"].map((group) => ({ group }));
  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link: new ApolloLink(
      (op) =>
        new Observable((observer) => {
          calls.push(op.operationName);
          const v = op.variables;
          if (op.operationName === "JourneyCurrentWeek") {
            observer.next({
              data: {
                ...(v.check
                  ? { trackingOne: { createdAt: ago(mode === "new" ? 3 : 23) } }
                  : {}),
                active: rows,
              },
            });
          } else {
            if (mode === "error") return observer.error(new Error("offline"));
            const data: Record<string, typeof rows> = {};
            for (const key of v.four ? ["a", "b", "c", "d"] : ["a", "b", "c"]) {
              ranges.push(v[key][0]);
              data[key] =
                mode === "capped" ? Array(v.limit).fill(rows[0]) : rows;
            }
            observer.next({ data });
          }
          observer.complete();
        }),
    ),
  });
  return {
    calls,
    ranges,
    load: (data = sample()) =>
      fetchJourneyActivity(client, data, new AbortController().signal),
  };
}

describe("journey activity", () => {
  it("uses at most three history batches, excludes the current UTC week and keeps estimates aggregate-only", async () => {
    const { calls, ranges, load } = fixture();
    const data = sample();
    const { history, current } = await load(data);
    expect(calls).toEqual([
      "JourneyCurrentWeek",
      ...Array(3).fill("JourneyHistoricalWeeks"),
    ]);
    expect(ranges).toEqual(
      Array.from({ length: 11 }, (_, i) => ({
        type: { eq: "AGENT_RUN" },
        name: { eq: "count" },
        user: { gt: 0 },
        createdAt: { and: [{ gte: ago(11 - i) }, { lt: ago(10 - i) }] },
      })),
    );
    expect(current?.get("")).toBe(2);
    expect(current?.get("t")).toBe(2);
    expect(history?.all.current.size).toBe(3);
    expect(history?.all.series.map((s) => s.value("regular"))).toEqual(
      Array(8).fill(1),
    );
    expect(history?.all.current.value("power")).toBeNull();
    expect(data.all.current.value("regular")).toBeNull();
    expect(data.users.every((p) => p.days === 0)).toBe(true);
    expect(reachedStop(history!.all.current)).toBe(-1);
    expect(
      reachedStop(history!.groups.find((g) => g.id === "t")!.current),
    ).toBe(2);
  });
  it("skips legacy reads for mature chat reports or when no earlier trend is available", async () => {
    for (const mode of ["old", "new"] as const) {
      const { load, calls } = fixture(mode);
      const { history } = await load(
        sample(mode === "old" ? end - 5 * WEEK : null),
      );
      expect(history).toBeUndefined();
      expect(calls).toEqual(["JourneyCurrentWeek"]);
    }
  });
  it.each(["capped", "error"] as const)(
    "discards %s history without hiding this week's count",
    async (mode) => {
      const { load, calls } = fixture(mode);
      const { history, unavailable, current } = await load();
      expect(history).toBeUndefined();
      expect(unavailable).toBe(true);
      expect(current?.get("")).toBe(2);
      expect(calls).toHaveLength(2);
    },
  );
});
