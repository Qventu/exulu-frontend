"use client";

import { useLocale, useTranslations } from "next-intl";
import Link from "next/link";
import { useState, type ReactNode } from "react";

import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";

import {
  DAY,
  milestones,
  rate,
  stages,
  type GroupReport,
  type Metric,
  type Participant,
  type Report,
  type Resource,
} from "./adoption";
import { TeamSelect, date, percent } from "./overview";
import { useVotes } from "./use-adoption";

export type Detail =
  | { kind: "team"; group: GroupReport }
  | { kind: "person"; person: Participant }
  | { kind: "agent" | "project"; row: Resource };
export type Dimension = "teams" | "users" | "projects";

function Rows<T extends { id: string; name: string }>({
  items,
  headers,
  cells,
  open,
  filters,
}: {
  items: T[];
  headers: string[];
  cells: (item: T) => ReactNode[];
  open: (item: T) => void;
  filters?: ReactNode;
}) {
  const t = useTranslations("analytics.journey");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const filtered = items.filter((item) =>
    item.name.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()),
  );
  const last = Math.max(0, Math.ceil(filtered.length / 20) - 1),
    current = Math.min(page, last);
  return (
    <div className="journey-table">
      <div className="table-actions">
        {filters}
        <input
          type="search"
          value={search}
          placeholder={t("search")}
          aria-label={t("search")}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(0);
          }}
        />
      </div>
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              {headers.map((h) => (
                <th key={h} scope="col">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filtered.slice(current * 20, current * 20 + 20).map((item) => (
              <tr key={item.id}>
                <th scope="row">
                  <button className="text" onClick={() => open(item)}>
                    {item.name}
                  </button>
                </th>
                {cells(item).map((cell, i) => (
                  <td key={i}>{cell}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!filtered.length && <p className="p-4">{t("none")}</p>}
      {last > 0 && (
        <div className="table-actions">
          <button disabled={!current} onClick={() => setPage(current - 1)}>
            {t("prev")}
          </button>
          <span>
            {current + 1} / {last + 1}
          </span>
          <button
            disabled={current === last}
            onClick={() => setPage(current + 1)}
          >
            {t("next")}
          </button>
        </div>
      )}
    </div>
  );
}

function Resources({
  data,
  kind,
  show,
}: {
  data: Report;
  kind: "project" | "agent";
  show: (value: Detail) => void;
}) {
  const t = useTranslations("analytics.journey"),
    locale = useLocale();
  const votes = useVotes(data.end, kind === "agent");
  const { rows, active, returned } =
    kind === "project" ? data.projects : data.agents;
  if (data.proxy && kind === "project") return <p>{t("noProjects")}</p>;
  if (!data.start) return <p>{t("noActivity")}</p>;
  return (
    <>
      <p>{t("contributors", { active, returned, resource: t(kind) })}</p>
      <p className="note">
        {t("overlap")} {votes && t("voteInfo")}
      </p>
      <Rows
        items={rows}
        open={(row) => show({ kind, row })}
        headers={[
          t(kind),
          t("people"),
          t("returned"),
          t("returnRate"),
          t("previous"),
          ...(votes ? [t("votes")] : []),
        ]}
        cells={(row) => {
          const [negative, positive] = votes?.get(row.id) ?? [0, 0];
          return [
            row.contributors.length,
            row.repeat,
            percent(rate(row.repeat, row.contributors.length), locale),
            data.all.previous.full && row.prior
              ? `${row.priorReturned}/${row.prior} · ${percent(rate(row.priorReturned, row.prior), locale)}`
              : "—",
            ...(votes ? [`${positive} / ${negative}`] : []),
          ];
        }}
      />
    </>
  );
}

function ActivityMix({ group }: { group: GroupReport }) {
  const t = useTranslations("analytics.journey"),
    locale = useLocale();
  const [index, setIndex] = useState(7);
  const labels = [t("regular"), t("two"), t("one"), t("zero")];
  function bands(i: number) {
    const {
      size,
      totals: { active, returned, regular },
    } = group.series[i];
    return [regular, returned - regular, active - returned, size - active];
  }
  function text(i: number) {
    return [
      date(group.series[i].end - DAY, locale),
      ...bands(i).map((count, j) => labels[j] + " " + count),
    ].join(" · ");
  }
  return (
    <div className="journey-summary">
      <div>
        <h3>{t("mix")}</h3>
        <div className="mix-bars" role="group" aria-label={t("trend")}>
          {group.series.map((s, i) => (
            <button
              key={i}
              aria-label={s.full && s.size ? text(i) : t("unavailable")}
              aria-pressed={i === index}
              disabled={!s.full || !s.size}
              onFocus={() => setIndex(i)}
              onClick={() => setIndex(i)}
            >
              {s.full && s.size > 0
                ? bands(i).map((value, j) => (
                    <i
                      key={j}
                      className={`band-${j}`}
                      style={{ height: `${(100 * value) / s.size}%` }}
                    />
                  ))
                : "—"}
            </button>
          ))}
        </div>
        <div className="note mt-2 flex justify-between" aria-hidden>
          {[0, 3, 7].map((i) => (
            <span key={i}>{date(group.series[i].end - DAY, locale)}</span>
          ))}
        </div>
        <p className="note">{t("trend")}</p>
      </div>
      <div>
        <h3>
          {date(group.series[index].end - DAY, locale)} ·{" "}
          {t("peopleTotal", { count: group.series[index].size })}
        </h3>
        <dl aria-live="polite">
          {labels.map((label, j) => (
            <div key={j}>
              <dt>
                <i className={`band-${j}`} />
                {label}
              </dt>
              <dd>
                {group.series[index].full && group.series[index].size
                  ? bands(index)[j]
                  : "—"}
              </dd>
            </div>
          ))}
        </dl>
        <p className="note">{t("mixInfo")}</p>
      </div>
    </div>
  );
}

export function Reports({
  data,
  dimension,
  choose,
  group,
  onTeam,
  show,
  agents,
}: {
  data: Report;
  dimension: Dimension;
  choose: (dimension: Dimension) => void;
  group: GroupReport;
  onTeam: (id: string) => void;
  show: (detail: Detail) => void;
  agents: boolean;
}) {
  const t = useTranslations("analytics.journey"),
    locale = useLocale();
  const [stage, setStage] = useState("");
  const names = new Map(
    data.groups.map((g) => [g.id, g.name || t("unassigned")]),
  );
  const users = data.users.filter(
    (p) => (!group.id || p.team === group.id) && (!stage || p.stage === stage),
  );
  return (
    <section className="journey-report">
      <h2>{t(agents ? "agents" : "adoption")}</h2>
      {!agents && (
        <div className="report-tabs">
          {(["teams", "users", "projects"] as const).map((d) => (
            <button
              key={d}
              aria-pressed={dimension === d}
              onClick={() => choose(d)}
            >
              {t(d)}
            </button>
          ))}
        </div>
      )}
      {agents || dimension === "projects" ? (
        <Resources
          kind={agents ? "agent" : "project"}
          data={data}
          show={show}
        />
      ) : dimension === "teams" ? (
        <>
          {data.all.current.full ? (
            <ActivityMix group={data.all} />
          ) : (
            <p>{t("mixInfo")}</p>
          )}
          <Rows
            items={data.groups.map((g) => ({ ...g, name: names.get(g.id)! }))}
            open={(g) => show({ kind: "team", group: g })}
            headers={[
              t("team"),
              t("people"),
              t("zero"),
              t("one"),
              t("two"),
              t("regular"),
              t("regularRate"),
            ]}
            cells={(g) => {
              const {
                size,
                totals: { active, returned, regular },
              } = g.current;
              return [
                size,
                ...(data.start
                  ? [
                      size - active,
                      active - returned,
                      returned - regular,
                      regular,
                      percent(rate(regular, size), locale),
                    ]
                  : Array(5).fill("—")),
              ];
            }}
          />
        </>
      ) : (
        <>
          <p className="note">{t("userInfo")}</p>
          <Rows
            items={users}
            open={(person) => show({ kind: "person", person })}
            filters={
              <>
                <TeamSelect report={data} team={group.id} onTeam={onTeam} />
                <select
                  value={stage}
                  aria-label={t("stage")}
                  onChange={(e) => setStage(e.target.value)}
                >
                  <option value="">{t("allStages")}</option>
                  {stages.map((s) => (
                    <option key={s} value={s}>
                      {t(`stage_${s}`)}
                    </option>
                  ))}
                </select>
              </>
            }
            headers={[
              t("person"),
              t("team"),
              t("stage"),
              t("weeks"),
              t("days"),
              t("features"),
            ]}
            cells={(p) => [
              names.get(p.team),
              t(`stage_${p.stage}`),
              data.start ? `${p.count} / 4` : "—",
              data.start ? p.days : "—",
              data.proxy || !data.start ? "—" : p.features.size,
            ]}
          />
        </>
      )}
    </section>
  );
}

export function Review({
  detail,
  close,
  data,
  metric,
  follow,
  viewUsers,
}: {
  detail: Detail;
  close: () => void;
  data: Report;
  metric: Metric;
  follow: (g: GroupReport) => void;
  viewUsers: (g: GroupReport) => void;
}) {
  const t = useTranslations("analytics.journey"),
    locale = useLocale();
  const title =
    detail.kind === "team"
      ? detail.group.name || t(detail.group.id ? "unassigned" : "all")
      : detail.kind === "person"
        ? detail.person.name
        : detail.row.name;
  const person = detail.kind === "person" ? detail.person : null;
  const team = detail.kind === "team" ? detail.group : null;
  const row = "row" in detail ? detail.row : null;
  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
        <SheetHeader>
          <SheetTitle className="break-words">{title}</SheetTitle>
          <SheetDescription>{t("reviewPeriod")}</SheetDescription>
        </SheetHeader>
        <div className="journey-review space-y-5 p-5 text-sm">
          {team && (
            <>
              <dl>
                {milestones.map((key) => (
                  <div key={key}>
                    <dt>{t(key)}</dt>
                    <dd>
                      {team.current.value(key) ?? "—"} / {team.current.size} ·{" "}
                      {percent(team.current.share(key), locale)}
                    </dd>
                  </div>
                ))}
              </dl>
              {team.change(metric) !== null && (
                <p>
                  {t("matched", {
                    count: team.matched.size,
                    from: percent(team.previous.share(metric), locale),
                    to: percent(team.matched.share(metric), locale),
                    metric: t(metric),
                  })}
                </p>
              )}
              <h3>{t("nextStep")}</h3>
              <p>{t(`action_${metric}`)}</p>
              <button onClick={() => viewUsers(team)}>{t("viewUsers")}</button>
              {team.current.full && team.current.value(metric) !== null && (
                <button onClick={() => follow(team)}>{t("track")}</button>
              )}
              {!team.current.full && <p>{t("baseline")}</p>}
            </>
          )}
          {person && (
            <>
              <h3>{t(`stage_${person.stage}`)}</h3>
              <dl>
                {person.weeks.map((days, i) => (
                  <div key={i}>
                    <dt>{t("week", { n: i + 1 })}</dt>
                    <dd>
                      {data.start ? days : "—"} {t("days")}
                    </dd>
                  </div>
                ))}
              </dl>
              {person.previous !== null && (
                <p>{t("priorWeeks", { count: person.previous })}</p>
              )}
              {person.features.size > 0 && (
                <p>
                  {Array.from(person.features)
                    .map((f) => t(`feature_${f}`))
                    .join(" · ")}
                </p>
              )}
              <h3>{t("agents")}</h3>
              {data.agents.rows
                .filter((a) => person.agents.has(a.id))
                .map((a) => (
                  <p key={a.id}>
                    {a.name} · {person.agents.get(a.id)!.size} {t("days")}
                  </p>
                ))}
              <p>{t("userInfo")}</p>
            </>
          )}
          {row && (
            <>
              <p>
                {t("returns", {
                  repeat: row.repeat,
                  active: row.contributors.length,
                })}
              </p>
              {detail.kind === "agent" && (
                <div className="flex flex-wrap gap-4">
                  <Link href="/feedback">{t("feedback")}</Link>
                  <Link href="/evals">{t("evals")}</Link>
                  <Link href="/session-optimization">{t("optimizer")}</Link>
                </div>
              )}
              <h3>{t("people")}</h3>
              <dl>
                {row.contributors.map((p) => (
                  <div key={p.id}>
                    <dt>{p.name}</dt>
                    <dd>
                      {p.count}/4 · {p.days} {t("days")}
                    </dd>
                  </div>
                ))}
              </dl>
            </>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
