// @vitest-environment jsdom
import {
  ApolloClient,
  ApolloLink,
  ApolloProvider,
  InMemoryCache,
  Observable,
} from "@apollo/client";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, expect, it, vi } from "vitest";

import messages from "@/messages/en.json";
import { report, WEEK } from "./adoption";
import { AnalyticsHub } from "./hub";

vi.mock("next/navigation", () => ({
  useRouter: () => ({}),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("./use-adoption", () => ({ useAdoption: () => ({ data, end }) }));
vi.mock("./follow-ups", () => ({ FollowUps: () => null }));
vi.mock("./reports", () => ({ Reports: () => null, Review: () => null }));
vi.mock("@/lib/session-savings/use-savings", () => ({
  useOptimizationSavings: () => ({}),
}));

const end = Date.UTC(2026, 11, 14);
const createdAt = new Date(end - 20 * WEEK).toISOString();
const data = report({
  accounts: [1, 2, 3].map((id) => ({
    id,
    team: id < 3 ? "t" : undefined,
    createdAt,
  })),
  teams: [{ id: "t", name: "Team A" }],
  end,
  start: null,
  proxy: false,
  roles: [],
  projects: [],
  agents: [],
  days: [],
});

function mount(hasHistory: boolean) {
  const calls: string[] = [];
  const rows = [{ group: "1" }];
  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link: new ApolloLink(
      (op) =>
        new Observable((observer) => {
          calls.push(op.operationName);
          observer.next({
            data:
              op.operationName === "JourneyCurrentWeek"
                ? {
                    trackingOne: hasHistory ? { createdAt } : null,
                    active: rows,
                  }
                : {
                    a: rows,
                    b: rows,
                    c: rows,
                    ...(op.variables.four ? { d: rows } : {}),
                  },
          });
          observer.complete();
        }),
    ),
  });
  const { container } = render(
    <NextIntlClientProvider locale="en" messages={messages} timeZone="UTC">
      <ApolloProvider client={client}>
        <AnalyticsHub section="journey" />
      </ApolloProvider>
    </NextIntlClientProvider>,
  );
  return { calls, container };
}

afterEach(cleanup);

it("uses the team's measured position while browsing the historical trend without refetching", async () => {
  const { calls, container } = mount(true);
  await screen.findByText("Climber · Base camp");
  screen.getByText("1 person received a chat answer this week");
  const climber = container.querySelector(".traveller")!;
  const base = climber.getAttribute("style");
  fireEvent.change(screen.getByRole("combobox"), { target: { value: "t" } });
  screen.getByText("Climber · Regulars");
  screen.getByText("Regulars over time");
  expect(container.querySelectorAll("[data-point]")).toHaveLength(8);
  expect(container.querySelector("#reading")?.textContent).toContain(
    "1 of 2 (50%)",
  );
  const reached = climber.getAttribute("style");
  expect(reached).not.toEqual(base);
  fireEvent.click(screen.getByRole("button", { name: "Next" }));
  screen.getByText("Power users over time");
  expect(container.querySelectorAll("[data-point]")).toHaveLength(0);
  expect(climber.getAttribute("style")).toEqual(reached);
  expect(
    container.querySelector('[aria-current="step"]')?.textContent,
  ).toContain("Regulars");
  fireEvent.click(screen.getByRole("button", { name: /1 Active/ }));
  expect(climber.getAttribute("style")).toEqual(reached);
  expect(calls).toHaveLength(4);
});

it("shows this week separately and leaves the climber at base camp when no historical activity is available", async () => {
  const { calls, container } = mount(false);
  await screen.findByText("Climber · Base camp");
  screen.getByText("1 person received a chat answer this week");
  expect(container.querySelector('[aria-current="step"]')).toBeNull();
  expect(container.querySelectorAll("[data-point]")).toHaveLength(0);
  expect(calls).toHaveLength(1);
});
