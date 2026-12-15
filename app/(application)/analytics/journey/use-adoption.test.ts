import {
  ApolloClient,
  ApolloLink,
  InMemoryCache,
  Observable,
} from "@apollo/client";
import { describe, expect, it } from "vitest";
import { DAY, WEEK } from "./adoption";
import { fetchReport } from "./use-adoption";

const end = Date.UTC(2026, 11, 14);
const iso = (date: number) => new Date(date).toISOString();

function fixture(proxy = false) {
  const calls: string[] = [];
  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link: new ApolloLink(
      (op) =>
        new Observable((observer) => {
          const { operationName, variables } = op;
          calls.push(operationName);
          const historical = variables.name === "optimization_input_tokens";
          if (operationName === "JourneyFirstObservation") {
            observer.next({
              data: {
                trackingOne:
                  historical === proxy
                    ? { createdAt: iso(end - 12 * WEEK) }
                    : null,
              },
            });
          } else {
            const day = operationName === "JourneyDays";
            if (day) {
              expect(variables.from).toBe(iso(end - 11 * WEEK));
              expect(variables.until).toBe(iso(end));
              expect(historical).toBe(proxy);
            }
            const items =
              operationName === "JourneyRoster"
                ? [
                    {
                      id: 1,
                      name: "Ada",
                      type: null,
                      createdAt: iso(end - 100 * DAY),
                    },
                  ]
                : day
                  ? [
                      {
                        user: 1,
                        project: "p",
                        label: proxy ? "a" : '["a","chat"]',
                        createdAt: iso(end - variables.page * WEEK),
                      },
                    ]
                  : operationName === "JourneyProjects"
                    ? [{ id: "p", name: "Test" }]
                    : [];
            observer.next({
              data: {
                rows: {
                  items,
                  pageInfo: { hasNextPage: day && variables.page === 1 },
                },
              },
            });
          }
          observer.complete();
        }),
    ),
  });
  return { calls, client };
}

describe("journey GraphQL", () => {
  it("follows all tracking pages and skips unlicensed identity roots", async () => {
    const { client, calls } = fixture();
    const data = await fetchReport(
      client,
      false,
      end,
      new AbortController().signal,
    );
    expect(data.projects.returned).toBe(1);
    expect(data.users[0].days).toBe(2);
    expect(calls.filter((n) => n === "JourneyDays")).toHaveLength(2);
    expect(calls).not.toContain("JourneyRoles");
    expect(calls).not.toContain("JourneyTeams");
  });
  it("keeps historical ledger activity separate and suppresses project inference", async () => {
    const { client, calls } = fixture(true);
    const data = await fetchReport(
      client,
      true,
      end,
      new AbortController().signal,
    );
    expect(data.proxy).toBe(true);
    expect(data.all.current.value("returned")).toBe(1);
    expect(data.projects.active).toBe(0);
    expect(calls).toContain("JourneyRoles");
    expect(calls).toContain("JourneyTeams");
  });
});
