"use client";

import { Calendar, Compass } from "@/components/icons";
import { useLocale, useTranslations } from "next-intl";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";

import {
  DAY,
  PERIOD,
  milestones,
  reachedStop,
  type GroupReport,
} from "./adoption";
import { FollowUps } from "./follow-ups";
import { Overview, Savings, date } from "./overview";
import { Reports, Review, type Detail, type Dimension } from "./reports";
import { useAdoption } from "./use-adoption";
import { useJourneyActivity } from "./use-journey-activity";

import "./journey.css";

const sections = [
  "journey",
  "adoption",
  "agents",
  "usage",
  "follow-ups",
] as const;
type Section = (typeof sections)[number];

export function analyticsSection(
  params: Pick<URLSearchParams, "get" | "has"> | null,
): Section {
  const explicit = sections.find((key) => key === params?.get("section"));
  if (explicit) return explicit;
  return ["type", "dimension", "range", "from", "to", "measure", "view"].some(
    (key) => params?.has(key),
  )
    ? "usage"
    : "journey";
}

export function AnalyticsHub({ section }: { section: Section }) {
  const params = useSearchParams(),
    router = useRouter();
  const t = useTranslations("analytics.journey"),
    locale = useLocale();
  const { data, error, end, retry } = useAdoption(section !== "usage");
  const activity = useJourneyActivity(data, section === "journey");
  const [team, setTeam] = useState("");
  const [selected, setIndex] = useState<number>();
  const [detail, setDetail] = useState<Detail>();
  const [plan, setPlan] = useState<GroupReport>();
  const group = data?.groups.find((g) => g.id === team) ?? data?.all;
  const history = section === "journey" ? activity?.history : undefined;
  const historicalGroup =
    history?.groups.find((g) => g.id === team) ?? history?.all;
  // Use historical estimates for the overview only while there are no
  // completed-week measurements. Drill-downs always use the original report.
  const estimated = !!historicalGroup && !data?.start;
  const overview = estimated ? historicalGroup : group;
  const index =
    selected ?? (overview ? Math.max(0, reachedStop(overview.current)) : 0);
  const raw = params?.get("group");
  const dimension = raw === "users" || raw === "projects" ? raw : "teams";
  function explore(group: Dimension) {
    setDetail(undefined);
    router.push(`/analytics?section=adoption&group=${group}`, {
      scroll: false,
    });
  }
  const metric = milestones[index];
  return (
    <div className="imp-journey">
      <div className="journey-nav">
        <nav aria-label={t("nav")}>
          {sections.map((s) => (
            <Link
              key={s}
              aria-current={section === s ? "page" : undefined}
              href={s === "journey" ? "/analytics" : `/analytics?section=${s}`}
              onClick={() => {
                setPlan(undefined);
                setDetail(undefined);
              }}
            >
              {s === "journey" && <Compass size={18} />} {t(s)}
            </Link>
          ))}
        </nav>
        {section !== "usage" && (
          <span>
            <Calendar size={16} /> {date(end - PERIOD, locale)} –{" "}
            {date(end - DAY, locale)} {new Date(end - DAY).getUTCFullYear()} ·
            UTC
          </span>
        )}
      </div>
      {section === "usage" ? (
        <div className="detailed-savings">
          <Savings details />
        </div>
      ) : error ? (
        <div className="journey-report">
          <p role="alert">{t("error")}</p>
          <button onClick={retry}>{t("retry")}</button>
          <Savings />
        </div>
      ) : !data ||
        !group ||
        !overview ||
        (section === "journey" && !data.start && !activity) ? (
        <div className="journey-placeholder" role="status">
          {t("loading")}
        </div>
      ) : (
        <>
          {estimated ? (
            <div className="coverage">{t("historicalOverview")}</div>
          ) : (
            (data.proxy ||
              (!data.all.current.full &&
                (section !== "journey" || data.start !== null))) && (
              <div className="coverage">
                {data.proxy && t("proxy")}{" "}
                {!data.start
                  ? t("noActivity")
                  : !data.all.current.full
                    ? t("partial", { date: date(data.start, locale) })
                    : null}
              </div>
            )
          )}
          {section === "journey" ? (
            <Overview
              report={data}
              group={overview}
              teams={estimated ? history!.groups : data.groups}
              estimated={estimated}
              historicalGroup={historicalGroup}
              activity={activity}
              onTeam={setTeam}
              index={index}
              select={setIndex}
              review={(group) => setDetail({ kind: "team", group })}
              explore={explore}
            />
          ) : section === "follow-ups" ? (
            <FollowUps report={data} initial={plan} metric={metric} />
          ) : (
            <Reports
              key={section + dimension}
              data={data}
              dimension={dimension}
              choose={explore}
              group={group}
              onTeam={setTeam}
              show={setDetail}
              agents={section === "agents"}
            />
          )}
          {detail && (
            <Review
              detail={detail}
              data={data}
              metric={metric}
              close={() => setDetail(undefined)}
              follow={(g) => {
                setPlan(g);
                setDetail(undefined);
                router.push("/analytics?section=follow-ups");
              }}
              viewUsers={(g) => {
                setTeam(g.id);
                explore("users");
              }}
            />
          )}
          <details className="methodology">
            <summary>{t("how")}</summary>
            <p>{t("methodRoster")}</p>
            <p>{t("methodClimber")}</p>
            {history && <p>{t("methodHistory")}</p>}
            <p>{t(data.proxy ? "proxy" : "methodActivity")}</p>
            {data.start && (
              <p>
                {t("first", {
                  date: new Date(data.start).toLocaleDateString(locale, {
                    timeZone: "UTC",
                  }),
                })}
              </p>
            )}
          </details>
        </>
      )}
    </div>
  );
}
