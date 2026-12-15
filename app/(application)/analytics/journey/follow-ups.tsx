"use client";

import { useLocale, useTranslations } from "next-intl";
import { useContext, useState } from "react";

import { UserContext } from "@/app/(application)/authenticated";
import {
  DAY,
  PERIOD,
  milestones,
  type GroupReport,
  type Metric,
  type Report,
} from "./adoption";
import { percent } from "./overview";

type Plan = {
  id: string;
  team: string;
  metric: Metric;
  owner: string;
  task: string;
  outcome: string;
  start: string;
  review: string;
  target: number;
  count: number;
  size: number;
  proxy: boolean;
  decision?: string;
  notes?: string;
};
const iso = (date: number) => new Date(date).toISOString().slice(0, 10);

function load(key: string): Plan[] | null {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? "[]");
    return Array.isArray(saved) &&
      saved.every(
        (p) => p && typeof p.id === "string" && milestones.includes(p.metric),
      )
      ? saved
      : null;
  } catch {
    return null;
  }
}

export function FollowUps({
  report,
  initial,
  metric,
}: {
  report: Report;
  initial?: GroupReport;
  metric: Metric;
}) {
  const t = useTranslations("analytics.journey"),
    locale = useLocale();
  const user = useContext(UserContext)?.user;
  const key = `imp.analytics.plans.v1.${user?.id}`;
  const [plans, setPlans] = useState(() => (user?.id ? load(key) : null));
  const [failed, setFailed] = useState(false);
  const [team, setTeam] = useState(initial?.id ?? "");
  const [goal, setGoal] = useState(metric);
  const [adding, setAdding] = useState(Boolean(initial));
  const groups = [report.all, ...report.groups];
  const group = groups.find((g) => g.id === team) ?? report.all;
  const count = group.current.value(goal);
  const [today] = useState(() => iso(Date.now()));
  function save(next: Plan[]) {
    try {
      localStorage.setItem(key, JSON.stringify(next));
      setPlans(next);
      setFailed(false);
      return true;
    } catch {
      setFailed(true);
      return false;
    }
  }
  function name(g: GroupReport) {
    return g.name || t(g.id ? "unassigned" : "all");
  }
  return (
    <section className="journey-report plans">
      <h2>{t("follow-ups")}</h2>
      <p>{t("local")}</p>
      {(failed || !plans) && <p role="alert">{t("storageError")}</p>}
      {!group.current.full && <p>{t("baseline")}</p>}
      {plans &&
        group.current.full &&
        (!adding ? (
          <button onClick={() => setAdding(true)}>{t("track")}</button>
        ) : (
          <form
            className="plan"
            onSubmit={(event) => {
              event.preventDefault();
              if (count === null) return;
              const values = new FormData(event.currentTarget);
              const field = (k: string) => String(values.get(k) ?? "").trim();
              if (
                save([
                  {
                    id: crypto.randomUUID(),
                    team,
                    metric: goal,
                    owner: field("owner"),
                    task: field("task"),
                    outcome: field("outcome"),
                    start: iso(report.end),
                    review: field("review"),
                    target: Number(field("target")),
                    count,
                    size: group.current.size,
                    proxy: report.proxy,
                  },
                  ...plans,
                ])
              )
                setAdding(false);
            }}
          >
            <label>
              {t("team")}
              <select value={team} onChange={(e) => setTeam(e.target.value)}>
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {name(g)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t("goal")}
              <select
                value={goal}
                onChange={(e) => setGoal(e.target.value as Metric)}
              >
                {milestones.map((m) => (
                  <option
                    key={m}
                    value={m}
                    disabled={group.current.value(m) === null}
                  >
                    {t(m)}
                  </option>
                ))}
              </select>
            </label>
            <p>
              {t("starting", {
                count: count ?? "—",
                total: group.current.size,
                date: iso(report.end - DAY),
              })}
            </p>
            {(["task", "owner", "outcome"] as const).map((field) => (
              <label key={field}>
                {t(field)}
                <input name={field} required maxLength={240} pattern=".*\S.*" />
              </label>
            ))}
            <label>
              {t("target")}
              <input
                type="number"
                name="target"
                min={0}
                max={group.current.size}
                required
              />
            </label>
            <label>
              {t("reviewDate")}
              <input
                type="date"
                name="review"
                min={today}
                defaultValue={iso(report.end + PERIOD)}
                required
              />
            </label>
            <button className="primary" disabled={count === null}>
              {t("save")}
            </button>{" "}
            <button type="button" onClick={() => setAdding(false)}>
              {t("cancel")}
            </button>
          </form>
        ))}
      {plans?.map((plan) => {
        const current = groups.find((g) => g.id === plan.team);
        const comparable =
          current &&
          report.proxy === plan.proxy &&
          current.current.full &&
          report.end >= Date.parse(plan.start) + PERIOD;
        return (
          <article className="plan" key={plan.id}>
            <p className="note">
              {plan.start} · {plan.owner} ·{" "}
              {t(
                plan.decision
                  ? "reviewed"
                  : plan.review <= today
                    ? "due"
                    : "planned",
              )}{" "}
              · {plan.review}
            </p>
            <h3>
              {current ? name(current) : t("unavailable")} · {plan.task}
            </h3>
            <p>
              {t(plan.metric)} · {plan.count}/{plan.size} → {plan.target}/
              {plan.size}
            </p>
            <p>
              {t("outcome")} · {plan.outcome}
            </p>
            <p>
              {comparable
                ? t("latest", {
                    share: percent(current.current.share(plan.metric), locale),
                    count: current.current.size,
                  })
                : t("pending")}
            </p>
            {plan.decision ? (
              <p>
                <strong>{t(plan.decision)}</strong> · {plan.notes}
              </p>
            ) : (
              <details>
                <summary>{t("record")}</summary>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const values = new FormData(e.currentTarget);
                    save(
                      plans.map((p) =>
                        p.id === plan.id
                          ? {
                              ...p,
                              decision: String(values.get("decision")),
                              notes: String(values.get("notes")),
                            }
                          : p,
                      ),
                    );
                  }}
                >
                  <label>
                    {t("decision")}
                    <select name="decision">
                      {["keep", "adjust", "stop"].map((k) => (
                        <option key={k} value={k}>
                          {t(k)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    {t("notes")}
                    <input name="notes" maxLength={500} required />
                  </label>
                  <button>{t("save")}</button>
                </form>
              </details>
            )}
            <button
              className="text"
              onClick={() => {
                if (window.confirm(t("removeConfirm")))
                  save(plans.filter((p) => p.id !== plan.id));
              }}
            >
              {t("remove")}
            </button>
          </article>
        );
      })}
    </section>
  );
}
