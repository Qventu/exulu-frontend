"use client";

import {
  ArrowLeft,
  ArrowRight,
  ChevronRight,
  Leaf,
  Users,
} from "@/components/icons";
import { useLocale, useTranslations } from "next-intl";
import Link from "next/link";
import { useId, useState, type CSSProperties } from "react";

import { formatEnergyRange } from "@/lib/session-savings/format-energy";
import { useOptimizationSavings } from "@/lib/session-savings/use-savings";

import {
  DAY,
  milestones,
  reachedStop,
  type GroupReport,
  type Metric,
  type Report,
} from "./adoption";
import { Mountain } from "./mountain";
import type { JourneyActivity } from "./use-journey-activity";

export const percent = (n: number | null, locale: string) =>
  n === null
    ? "—"
    : new Intl.NumberFormat(locale, {
        style: "percent",
        maximumFractionDigits: 1,
      }).format(n);
export const date = (n: number, locale: string) =>
  new Date(n).toLocaleDateString(locale, {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });

export function TeamSelect({
  report,
  team,
  onTeam,
}: {
  report: Report;
  team: string;
  onTeam: (id: string) => void;
}) {
  const t = useTranslations("analytics.journey");
  return (
    <label className="team-scope">
      <Users aria-hidden />
      <select
        id="journey-team"
        value={team}
        onChange={(e) => onTeam(e.target.value)}
        aria-label={t("team")}
      >
        <option value="">{t("all")}</option>
        {report.groups.map((g) => (
          <option key={g.id} value={g.id}>
            {g.name || t("unassigned")}
          </option>
        ))}
      </select>
    </label>
  );
}

export function Trend({
  group,
  metric,
  historical,
  unavailable,
  pending,
}: {
  group: GroupReport;
  metric: Metric;
  historical: boolean;
  unavailable?: boolean;
  pending: boolean;
}) {
  const locale = useLocale(),
    t = useTranslations("analytics.journey");
  const [point, setPoint] = useState(7);
  const gradient = useId();
  const values = group.series.map((s) => (s.full ? s.share(metric) : null));
  const valid = values.flatMap((v, i) =>
    v === null ? [] : [{ i, v: v * 100 }],
  );
  const low = Math.min(...valid.map((p) => p.v)),
    high = Math.max(...valid.map((p) => p.v));
  const step = high - low > 50 ? 25 : high - low > 20 ? 10 : 5;
  const floor = Math.max(0, Math.floor((low - 1) / step) * step);
  const ceiling = Math.min(100, Math.ceil((high + 1) / step) * step);
  const top = (v: number) => (100 * (ceiling - v)) / (ceiling - floor);
  const first = valid[0]?.i ?? 0;
  const left = (i: number) => (100 * (i - first)) / Math.max(1, 7 - first);
  const line = valid.map(({ i, v }) => `${left(i)},${top(v)}`).join(" ");
  function reading(i: number) {
    const s = group.series[i];
    return `${date(s.end - DAY, locale)} · ${t("ratio", { count: s.value(metric) ?? "—", total: s.size })} (${percent(values[i], locale)})`;
  }
  return (
    <section className="trend-report">
      <h3>{t("overTime", { metric: t(metric) })}</h3>
      {valid.length < 2 ? (
        <p className="note my-4">
          {valid.length === 1 && (
            <>
              <strong>{reading(valid[0].i)}</strong>
              <br />
            </>
          )}
          {pending
            ? t("loading")
            : !group.current.size
              ? t("empty")
              : unavailable && metric !== "power"
                ? t("historyUnavailable")
                : t(metric === "power" ? "powerHistory" : "needHistory")}
        </p>
      ) : (
        <>
          <div className="trend-meta">
            <span>{group.name || t(group.id ? "unassigned" : "all")}</span>
            <output id="reading">{reading(point)}</output>
          </div>
          <div className="rolling-plot" role="group" aria-label={t("trend")}>
            {Array.from(
              { length: 1 + (ceiling - floor) / step },
              (_, i) => floor + step * i,
            ).map((v) => (
              <span
                key={v}
                className="plot-guide"
                style={{ top: `${top(v)}%` }}
              >
                <span>{v}%</span>
              </span>
            ))}
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
              <defs>
                <linearGradient id={gradient} x1="0" x2="0" y1="0" y2="100%">
                  <stop stopColor="currentColor" stopOpacity=".24" />
                  <stop offset="1" stopColor="currentColor" stopOpacity=".02" />
                </linearGradient>
              </defs>
              <polygon
                fill={`url(#${gradient})`}
                points={`${left(valid[0].i)},100 ${line} 100,100`}
              />
              <polyline
                fill="none"
                stroke="currentColor"
                strokeWidth="2.6"
                vectorEffect="non-scaling-stroke"
                strokeLinejoin="round"
                points={line}
              />
            </svg>
            {valid.map(({ i, v }) => (
              <button
                key={i}
                data-point={i}
                aria-pressed={i === point}
                aria-label={reading(i)}
                onFocus={() => setPoint(i)}
                onClick={() => setPoint(i)}
                onMouseEnter={() => setPoint(i)}
                style={
                  {
                    left: `${left(i)}%`,
                    "--height": `${top(v)}%`,
                  } as CSSProperties
                }
              >
                <i />
                {(i === first ||
                  i === 7 ||
                  (first < 4 && i === Math.floor((first + 7) / 2))) && (
                  <span>{date(group.series[i].end - DAY, locale)}</span>
                )}
              </button>
            ))}
          </div>
          <p className="note">{t(historical ? "historicalTrend" : "trend")}</p>
        </>
      )}
    </section>
  );
}

export function Savings({ details = false }: { details?: boolean }) {
  const t = useTranslations("analytics.journey"),
    locale = useLocale();
  const { data, loading } = useOptimizationSavings({ days: 30 });
  const energy =
    data && formatEnergyRange(data.energyLowWh, data.energyHighWh, locale);
  const number = new Intl.NumberFormat(locale, {
    notation: details ? "standard" : "compact",
    maximumFractionDigits: 1,
  });
  const total = data ? data.inputTokens + data.savedTokens : 0;
  const share = data && total ? data.savedTokens / total : null;
  return (
    <section className="savings-report">
      <h3>{t("savings")}</h3>
      <p className="note">{t("scope")}</p>
      {!data || share === null ? (
        <p className="my-4 note">
          {t(loading ? "loading" : data ? "noInputs" : "unavailable")}
        </p>
      ) : (
        <>
          <Link
            className="footprint"
            href={
              details ? "/session-optimization" : "/analytics?section=usage"
            }
          >
            <span
              className="saved-ring"
              style={{ "--saved": `${share * 100}%` } as CSSProperties}
            >
              <b>{percent(share, locale)}</b>
            </span>
            <span>
              <b>{number.format(data.savedTokens)}</b>
              {t("avoided")}
            </span>
            <ChevronRight aria-hidden />
          </Link>
          {energy && (
            <div className="power-range">
              <Leaf aria-hidden />
              <div>
                <b>{energy.text}</b>
                <p className="note">{t("energy")}</p>
              </div>
            </div>
          )}
          {details && (
            <div className="space-y-2">
              <p>
                {t("inputs", {
                  input: number.format(data.inputTokens),
                  calls: number.format(data.utilityCalls),
                })}
              </p>
              <p className="note">
                {t("method")}{" "}
                {energy && t("estimate", { version: data.energyTableVersion })}
              </p>
              <Link className="underline" href="/session-optimization">
                {t("optimizer")}
              </Link>
            </div>
          )}
        </>
      )}
    </section>
  );
}

export function Overview({
  report,
  group,
  teams,
  estimated,
  historicalGroup,
  activity,
  onTeam,
  index,
  select,
  review,
  explore,
}: {
  report: Report;
  group: GroupReport;
  teams: GroupReport[];
  estimated: boolean;
  historicalGroup?: GroupReport;
  activity?: JourneyActivity;
  onTeam: (id: string) => void;
  index: number;
  select: (index: number) => void;
  review: (group: GroupReport) => void;
  explore: (group: "teams" | "users" | "projects") => void;
}) {
  const t = useTranslations("analytics.journey"),
    locale = useLocale();
  const metric = milestones[index],
    label = t(metric);
  const { current, previous, matched } = group;
  const count = current.value(metric);
  const reached = reachedStop(current);
  const historicalTrend = metric !== "power" && historicalGroup;
  const sorted = [...teams].sort(
    (a, b) => (b.current.share(metric) ?? -1) - (a.current.share(metric) ?? -1),
  );
  const declines = sorted
    .filter((g) => (g.change(metric) ?? 0) < 0)
    .sort((a, b) => a.change(metric)! - b.change(metric)!);
  const focus =
    group.id || count === null
      ? group
      : (declines[0] ?? sorted.at(-1) ?? group);
  const focusName = focus.name || t(focus.id ? "unassigned" : "all");
  const threshold = t(
    estimated && metric !== "power"
      ? `historical_${metric}`
      : report.proxy && metric === "active"
        ? "proxyActive"
        : `rule_${metric}`,
  );
  const change = group.change(metric);
  const title =
    count === null
      ? label
      : change === null || !change || matched.size !== current.size
        ? t("headline", {
            metric: label,
            share: percent(current.share(metric), locale),
          })
        : t(change > 0 ? "rose" : "fell", {
            metric: label,
            from: percent(previous.share(metric), locale),
            to: percent(current.share(metric), locale),
          });
  return (
    <section aria-labelledby="journey-title">
      <div className="journey-head">
        <div>
          <h2 id="journey-title">{t("title")}</h2>
          <div className="journey-progress" aria-live="polite">
            <span title={t("methodClimber")}>
              {t("climber", {
                stage: reached < 0 ? t("baseCamp") : t(milestones[reached]),
              })}
            </span>
            {activity && (
              <span>
                {activity.current
                  ? t("thisWeek", {
                      count: activity.current.get(group.id) ?? 0,
                    })
                  : t("weekUnavailable")}
              </span>
            )}
          </div>
        </div>
        <div className="journey-controls">
          <TeamSelect report={report} team={group.id} onTeam={onTeam} />
          <div className="step-controls">
            <button
              disabled={!index}
              aria-label={t("prev")}
              onClick={() => select(index - 1)}
            >
              <ArrowLeft />
            </button>
            <span id="position">{t("exploreMetric", { step: index + 1 })}</span>
            <button
              disabled={index === 3}
              aria-label={t("next")}
              onClick={() => select(index + 1)}
            >
              <ArrowRight />
            </button>
          </div>
        </div>
      </div>
      <div className="journey-sheet" role="group" aria-label={t("milestones")}>
        <Mountain
          current={current}
          index={index}
          select={(i) => {
            if (i >= 0 && i < 4) select(i);
          }}
        />
        <div id="chapter" aria-live="polite" aria-atomic="true">
          <div className="finding" key={metric + group.id}>
            <h3>{title}</h3>
            <p>
              {count === null
                ? t(
                    !current.size
                      ? "empty"
                      : estimated || report.proxy
                        ? "noFeatures"
                        : "noActivity",
                  )
                : t("finding", {
                    count,
                    total: current.size,
                    rule: threshold,
                  })}{" "}
              {!group.id &&
                declines.length > 0 &&
                t("declined", { team: focusName })}
            </p>
          </div>
          {estimated ? (
            <Link className="primary" href="/analytics?section=usage">
              {t("usage")} <ArrowRight />
            </Link>
          ) : count === null ? (
            <button className="primary" onClick={() => explore("users")}>
              {t("viewUsers")} <ArrowRight />
            </button>
          ) : (
            <button className="primary" onClick={() => review(focus)}>
              {t("review", { team: focusName })} <ArrowRight />
            </button>
          )}
        </div>
      </div>
      <div className="highlights">
        <Trend
          key={metric + group.id + Boolean(historicalTrend)}
          group={historicalTrend || group}
          metric={metric}
          historical={!!historicalTrend}
          unavailable={activity?.unavailable}
          pending={!activity}
        />
        <section className="compare-report">
          <h3>{t("byTeam", { metric: label })}</h3>
          <div className="team-bars">
            {sorted.map((g) => {
              const share = g.current.share(metric),
                prior = g.previous.full ? g.previous.share(metric) : null;
              const name = g.name || t("unassigned");
              const text = `${name} · ${g.current.value(metric) ?? "—"}/${g.current.size} · ${percent(share, locale)} · ${t("previous")} ${percent(prior, locale)}`;
              return (
                <button
                  key={g.id}
                  aria-label={text}
                  title={text}
                  aria-pressed={group.id === g.id}
                  onClick={() => onTeam(group.id === g.id ? "" : g.id)}
                >
                  <span>{name}</span>
                  <span className="team-gauge" aria-hidden>
                    <i style={{ width: `${100 * (share ?? 0)}%` }} />
                    {prior !== null && (
                      <i style={{ left: `${100 * prior}%` }} />
                    )}
                  </span>
                  <b>{percent(share, locale)}</b>
                </button>
              );
            })}
          </div>
          {previous.full && (
            <p className="note benchmark">
              <i />
              {t("previous")}
            </p>
          )}
        </section>
        <Savings />
      </div>
      <div className="more-data">
        <div className="report-links">
          <span>{t("explore")}</span>
          {(["teams", "users", "projects"] as const).map((g) => (
            <button key={g} className="text" onClick={() => explore(g)}>
              {t(g)} <ChevronRight />
            </button>
          ))}
        </div>
        <Link className="text" href="/analytics?section=usage">
          {t("usage")} <ArrowRight />
        </Link>
      </div>
    </section>
  );
}
