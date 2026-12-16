"use client";

import { useQuery } from "@apollo/client";
import {
  ArrowUpRight,
  ChevronRight,
  Pause,
  Play,
  RotateCcw,
  X,
  Network,
} from "@/components/icons";
import { useLocale, useTranslations } from "next-intl";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { RelativeTime } from "@/components/primitives/relative-time";
import { GET_CONTEXT_PROJECTION_STATUS } from "@/lib/graphql/operations/context-map";
import { cn } from "@/lib/utils";
import { GET_MEMORY_NETWORK } from "../../queries";
import {
  topicOf,
  type MapTopic,
} from "@/components/widgets/context-map/map-data";
import {
  brainLayout,
  mapped,
  type Coordinates,
  drawBrain,
  initialAngle,
  position,
} from "./brain-shape";
import styles from "./memory-brain.module.css";

export type BrainNode = Coordinates & {
  id: string;
  name: string | null;
  type: string | null;
  createdAt: string | null;
  links: string[];
};
type Props = {
  contextId: string;
  visible: number;
  itemHref: (id: string) => string;
  conflicts: Set<string>;
  children: React.ReactNode;
  emptyState?: React.ReactNode;
};

const colors = [
  "#54e6da",
  "#feb970",
  "#b2a1ff",
  "#fa8bcb",
  "#83d0ff",
  "#b5ef7e",
  "#fde387",
];
function colorOf(type: string | null) {
  const standard = [
    "FEEDBACK",
    "PREFERENCE",
    "FACT",
    "DECISION",
    "INSTRUCTION",
    "OTHER",
  ].indexOf(type ?? "");
  if (standard >= 0) return colors[standard];
  const text = type ?? "";
  const idx = Array.from(text).reduce(
    (n, c) => (n * 31 + c.charCodeAt(0)) >>> 0,
    0,
  );
  return colors[idx % colors.length];
}

function BrainScene({
  nodes,
  highlighted,
  regionColors,
  active,
  onSelect,
  onHover,
  conflicts,
  muted,
}: {
  nodes: BrainNode[];
  highlighted: Set<string> | null;
  regionColors: Map<string, string>;
  active: string | null;
  onSelect: (id: string) => void;
  onHover: (id: string | null) => void;
  conflicts: Set<string>;
  muted: boolean;
}) {
  const t = useTranslations("memory.network");
  const canvas = React.useRef<HTMLCanvasElement>(null);
  const [angle, setAngle] = React.useState(initialAngle);
  const drag = React.useRef<{
    x: number;
    y: number;
    yaw: number;
    pitch: number;
  } | null>(null);
  React.useEffect(() => {
    if (!canvas.current || typeof CanvasRenderingContext2D === "undefined")
      return;
    drawBrain(canvas.current, angle);
  }, [angle]);
  const layout = React.useMemo(() => brainLayout(nodes), [nodes]);
  const coords = nodes.map((node, i) => ({
    ...position(layout[i]!, angle),
    node,
  }));
  const byId = new Map(coords.map((p) => [p.node.id, p]));
  const highlight = active ? byId.get(active) : null;
  const links = coords.flatMap((from) =>
    from.node.links.flatMap((id) => {
      const to = byId.get(id);
      if (!to) return [];
      const lit = active === from.node.id || active === id;
      const controlX = (from.x + to.x) / 2 + (from.y - to.y) * 0.13;
      const controlY = (from.y + to.y) / 2 + (to.x - from.x) * 0.13;
      return [
        <path
          key={from.node.id + ":" + id}
          d={`M${from.x},${from.y} Q${controlX},${controlY} ${to.x},${to.y}`}
          stroke={
            lit
              ? "#fff"
              : (regionColors.get(from.node.id) ?? colorOf(from.node.type))
          }
          strokeWidth={lit ? 2.3 : 1.55}
          opacity={
            lit
              ? 0.98
              : highlight ||
                  (highlighted &&
                    !(highlighted.has(from.node.id) && highlighted.has(id)))
                ? 0.09
                : Math.max(0.22, 0.82 - nodes.length * 0.008)
          }
          className={lit ? styles.link : undefined}
        />,
      ];
    }),
  );
  return (
    <div className={styles.stage}>
      <div
        className={styles.scene}
        onPointerDown={(e) => {
          if (e.button !== 0 || (e.target as HTMLElement).closest("button"))
            return;
          drag.current = { x: e.clientX, y: e.clientY, ...angle };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const start = drag.current;
          if (!start || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
          setAngle({
            yaw: start.yaw + (e.clientX - start.x) * 0.009,
            pitch: Math.max(
              -1.35,
              Math.min(1.35, start.pitch + (e.clientY - start.y) * 0.008),
            ),
          });
        }}
        onLostPointerCapture={() => {
          drag.current = null;
        }}
      >
        <canvas
          aria-hidden
          ref={canvas}
          width="1360"
          height="800"
          style={{
            opacity: muted ? 0.48 : Math.min(0.97, 0.64 + nodes.length * 0.026),
          }}
        />
        <svg viewBox="0 0 680 400" fill="none" aria-hidden>
          {links}
        </svg>
        {coords.map(({ x, y, node, depth }) => {
          const lit = active === node.id;
          const nearby =
            highlight &&
            (highlight.node.links.includes(node.id) ||
              node.links.includes(highlight.node.id));
          return (
            <button
              type="button"
              key={node.id}
              aria-label={node.name || t("untitled")}
              onMouseEnter={() => onHover(node.id)}
              onMouseLeave={() => onHover(null)}
              onFocus={() => onHover(node.id)}
              onBlur={() => onHover(null)}
              onClick={() => onSelect(node.id)}
              className={styles.node}
              data-active={lit}
              data-conflict={conflicts.has(node.id)}
              style={{
                left: x / 6.8 + "%",
                top: y / 4 + "%",
                color: regionColors.get(node.id) ?? colorOf(node.type),
                zIndex: lit ? 40 : Math.round(10 + depth * 7),
                opacity: highlight
                  ? !lit && !nearby
                    ? 0.32
                    : 1
                  : highlighted && !highlighted.has(node.id)
                    ? 0.19
                    : 1,
              }}
            >
              <span />
              {lit && (
                <b
                  className={cn(
                    styles.tooltip,
                    x > 446 && styles.right,
                    x < 229 && styles.left,
                  )}
                >
                  {node.name || t("untitled")}
                </b>
              )}
            </button>
          );
        })}
      </div>
      {angle !== initialAngle && (
        <button
          type="button"
          className={styles.reset}
          onClick={() => setAngle(initialAngle)}
          aria-label={t("reset")}
        >
          <RotateCcw className="size-4" />
        </button>
      )}
    </div>
  );
}

export function MemoryBrain(props: Props) {
  const t = useTranslations("memory.network");
  const params = useSearchParams();
  const [map, setMap] = React.useState(
    () => !!(params?.get("selected") || params?.get("topic")),
  );
  const variables = { contextId: props.contextId };
  const projection = useQuery<{
    contextProjectionStatus: {
      fitted: boolean;
      mappedChunks: number;
      fittedAt: string | null;
    } | null;
  }>(GET_CONTEXT_PROJECTION_STATUS, {
    variables,
    skip: !!props.emptyState || map,
    pollInterval: 60_000,
    fetchPolicy: "cache-and-network",
  });
  const status = projection.data?.contextProjectionStatus;
  const canMap = status?.fitted && status.mappedChunks > 0;
  const query = useQuery<{
    memoryNetwork: BrainNode[];
    contextMapTopics: MapTopic[];
  }>(GET_MEMORY_NETWORK, {
    variables,
    fetchPolicy: "no-cache",
    skip: !!props.emptyState || map,
  });
  const { refetch } = query;
  const revision = status && `${status.fittedAt}-${status.mappedChunks}`;
  const lastRevision = React.useRef<string | undefined>(undefined);
  React.useEffect(() => {
    if (!revision || map || props.emptyState) return;
    if (lastRevision.current && lastRevision.current !== revision) {
      void refetch().catch(() => undefined);
    }
    lastRevision.current = revision;
  }, [revision, map, props.emptyState, refetch]);
  if (map)
    return (
      <>
        <Button
          size="sm"
          className="self-start"
          variant="outline"
          onClick={() => {
            const next = new URL(window.location.href);
            next.searchParams.delete("selected");
            next.searchParams.delete("topic");
            window.history.replaceState(window.history.state, "", next);
            setMap(false);
          }}
        >
          {t("back")}
        </Button>
        {props.children}
      </>
    );
  return (
    <div>
      {query.error && !props.emptyState ? (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-xl border p-5 text-sm"
        >
          {t("error")}
          <Button
            size="sm"
            variant="outline"
            onClick={() => void refetch().catch(() => undefined)}
          >
            {t("retry")}
          </Button>
        </div>
      ) : (
        <NetworkView
          {...props}
          nodes={query.data?.memoryNetwork ?? []}
          topics={canMap ? (query.data?.contextMapTopics ?? []) : []}
          fitted={!!canMap}
          onExplore={() => setMap(true)}
          loading={!props.emptyState && query.loading}
        />
      )}
    </div>
  );
}

function NetworkView({
  nodes,
  topics,
  fitted,
  onExplore,
  loading,
  visible,
  itemHref,
  conflicts,
  emptyState,
}: Props & {
  nodes: BrainNode[];
  topics: MapTopic[];
  fitted: boolean;
  onExplore: () => void;
  loading: boolean;
}) {
  const t = useTranslations("memory.network");
  const locale = useLocale();
  const [limit, setLimit] = React.useState<number | null>(null);
  const [playing, setPlaying] = React.useState(false);
  const [picked, pick] = React.useState<string | null>(null);
  const [hover, hoverNode] = React.useState<string | null>(null);
  const length = nodes.length;
  const step = Math.min(limit ?? length, length);
  const [region, chooseRegion] = React.useState<string | null>(null);
  const shown = React.useMemo(() => {
    const rows = nodes.slice(length - step).reverse();
    return fitted
      ? rows
      : rows.map((n) => ({ ...n, x: null, y: null, z: null }));
  }, [nodes, length, step, fitted]);
  const semantic = shown.some(mapped);
  const groups = React.useMemo(() => {
    const members = new Map<string, BrainNode[]>();
    for (const n of shown) {
      if (!mapped(n)) continue;
      const id = topicOf(n, topics);
      if (id == null) continue;
      const bucket = members.get(id) ?? [];
      bucket.push(n);
      members.set(id, bucket);
    }
    return topics.flatMap((topic, index) => {
      const group = members.get(topic.id);
      if (!group?.length) return [];
      // Private-only regions have no shared descriptive label. Use the closest
      // visible memory as an example, scoped to this viewer and replay step.
      const distance = (n: BrainNode) =>
        mapped(n)
          ? (n.x - topic.x) ** 2 + (n.y - topic.y) ** 2 + (n.z - topic.z) ** 2
          : Infinity;
      const example = group.reduce((a, b) =>
        distance(a) <= distance(b) ? a : b,
      );
      const label = /^Topic \d+$/.test(topic.label)
        ? example.name || topic.label
        : topic.label;
      return [
        { id: topic.id, label, group, color: colors[index % colors.length]! },
      ];
    });
  }, [topics, shown]);
  const regionColors = React.useMemo(
    () =>
      new Map(
        groups.flatMap((g) => g.group.map((n) => [n.id, g.color] as const)),
      ),
    [groups],
  );
  const current = groups.find((g) => g.id === region);
  const highlighted = current ? new Set(current.group.map((n) => n.id)) : null;
  const selected = shown.find((n) => n.id === picked);
  const neighbors = selected
    ? shown.filter(
        (n) => selected.links.includes(n.id) || n.links.includes(selected.id),
      )
    : null;
  const recent = [...shown].reverse();
  const format = (row?: BrainNode) => {
    if (!row?.createdAt) return "";
    const d = new Date(row.createdAt);
    return Number.isNaN(d.getTime())
      ? ""
      : d.toLocaleDateString(locale, {
          day: "numeric",
          month: "short",
          year: "numeric",
        });
  };
  const select = (id: string) => {
    setPlaying(false);
    pick(id);
    chooseRegion(null);
    hoverNode(null);
  };
  React.useEffect(() => {
    if (!playing) return;
    if (step >= length) {
      setPlaying(false);
      return;
    }
    const interval = window.setTimeout(
      () => setLimit(step + 1),
      Math.max(90, Math.min(1200, 8500 / length)),
    );
    return () => window.clearTimeout(interval);
  }, [step, length, playing]);
  const links = shown.reduce((count, n) => count + n.links.length, 0);
  const timeline = length > 1;
  const countLabel = t("counts", { count: step, links });
  return (
    <>
      {fitted && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          {groups.length > 1 && (
            <div
              role="group"
              aria-label={t("regions")}
              className="flex min-w-0 items-center gap-2 overflow-x-auto py-1"
            >
              <span className="mr-1 text-xs font-medium text-muted-foreground">
                {t("regions")}
              </span>
              {groups.map((g) => (
                <button
                  type="button"
                  key={g.id}
                  aria-pressed={g.id === current?.id}
                  title={g.label}
                  className="inline-flex shrink-0 max-w-full items-center gap-2 rounded-full border px-3 py-1.5 text-xs hover:bg-muted aria-pressed:border-violet-400 aria-pressed:bg-violet-500/10"
                  onClick={() => {
                    setPlaying(false);
                    pick(null);
                    hoverNode(null);
                    chooseRegion(region === g.id ? null : g.id);
                  }}
                >
                  <span
                    className="size-2 shrink-0 rounded-full"
                    style={{ backgroundColor: g.color }}
                  />
                  <span className="max-w-48 truncate">{g.label}</span>
                  <span className="tabular-nums text-muted-foreground">
                    {g.group.length}
                  </span>
                </button>
              ))}
            </div>
          )}

          <Button
            size="sm"
            className="ml-auto shrink-0"
            variant="outline"
            onClick={onExplore}
          >
            <Network className="mr-2 size-4" />
            {t("map")}
          </Button>
        </div>
      )}
      <section className={styles.network} aria-label={t("title")}>
        <div className={styles.space}>
          <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 px-5 pt-4 text-sm">
            <h2 className="font-semibold tracking-tight">{t("title")}</h2>
            <span className="text-xs tabular-nums text-[#c2c2d9]">
              {loading ? t("loading") : countLabel}
            </span>
          </div>
          <BrainScene
            nodes={shown}
            highlighted={highlighted}
            regionColors={regionColors}
            active={hover || selected?.id || null}
            onSelect={select}
            onHover={hoverNode}
            conflicts={conflicts}
            muted={!length}
          />
          {timeline && (
            <div className="relative flex items-center gap-4 border-t border-white/10 bg-white/[.025] px-4 py-3 sm:px-5">
              <button
                type="button"
                className={styles.play}
                onClick={() => {
                  if (!playing && step >= length) setLimit(1);
                  pick(null);
                  chooseRegion(null);
                  hoverNode(null);
                  setPlaying(!playing);
                }}
                aria-label={t(playing ? "pause" : "play")}
                title={t(playing ? "pause" : "play")}
              >
                {playing ? (
                  <Pause className="size-4" fill="currentColor" />
                ) : (
                  <Play className="ml-0.5 size-4" fill="currentColor" />
                )}
              </button>
              <div className="min-w-0 flex-1">
                <div className="flex justify-between gap-2 text-xs text-[#c6c6d9]">
                  <span>{t("growth")}</span>
                  <span className="truncate text-white">
                    {format(recent[0])}
                  </span>
                </div>
                <input
                  aria-label={t("growth")}
                  aria-valuetext={countLabel + " · " + format(recent[0])}
                  className={styles.slider}
                  type="range"
                  min={1}
                  max={length}
                  step={1}
                  value={step}
                  onChange={(e) => {
                    setPlaying(false);
                    pick(null);
                    hoverNode(null);
                    chooseRegion(null);
                    setLimit(Number(e.target.value));
                  }}
                />
              </div>
            </div>
          )}
        </div>
        <div className={styles.panel}>
          {emptyState ||
            (loading ? (
              <p role="status" className="p-6 text-sm text-muted-foreground">
                {t("loading")}
              </p>
            ) : !length ? (
              <p className="p-6 text-sm text-muted-foreground">{t("none")}</p>
            ) : (
              <>
                {selected ? (
                  <div className="space-y-2 border-b p-5">
                    <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                      <span className="truncate">
                        {selected.type} · {format(selected)}
                      </span>
                      <button
                        type="button"
                        className="rounded-md p-1 hover:bg-muted"
                        aria-label={t("clear")}
                        onClick={() => {
                          pick(null);
                          hoverNode(null);
                        }}
                      >
                        <X className="size-4" />
                      </button>
                    </div>
                    <Link
                      className="block break-words text-base font-semibold leading-snug hover:underline"
                      href={itemHref(selected.id)}
                    >
                      {selected.name || t("untitled")}{" "}
                      <ArrowUpRight className="inline size-4" />
                    </Link>
                    <Link
                      href={itemHref(selected.id)}
                      className="inline-block text-xs font-medium text-violet-700 dark:text-violet-300"
                    >
                      {t("open")}
                    </Link>
                  </div>
                ) : null}
                <div className="flex items-center justify-between gap-2 px-5 pb-2 pt-4">
                  <h3 className="truncate text-sm font-semibold">
                    {current?.label ?? t(selected ? "related" : "recent")}
                  </h3>
                  <span className="text-xs tabular-nums text-muted-foreground">
                    {neighbors?.length ?? current?.group.length ?? shown.length}
                  </span>
                </div>
                <div
                  className={styles.list}
                  key={selected?.id ?? region ?? "all"}
                >
                  {(
                    neighbors ??
                    (current ? [...current.group].reverse() : recent)
                  ).map((n) => (
                    <button
                      type="button"
                      key={n.id}
                      className={cn(
                        "flex w-full items-center gap-3 rounded-lg px-3 py-3 text-left hover:bg-muted",
                        hover === n.id && "bg-muted",
                      )}
                      onClick={() => select(n.id)}
                      onMouseEnter={() => hoverNode(n.id)}
                      onMouseLeave={() => hoverNode(null)}
                      onFocus={() => hoverNode(n.id)}
                      onBlur={() => hoverNode(null)}
                    >
                      <span
                        className="size-2.5 shrink-0 rounded-full"
                        style={{
                          backgroundColor:
                            regionColors.get(n.id) ?? colorOf(n.type),
                        }}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">
                          {n.name || t("untitled")}
                        </span>
                        <span className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">
                          <span className="truncate capitalize">
                            {(n.type ?? "").replaceAll("_", " ").toLowerCase()}
                          </span>
                          {n.createdAt && (
                            <>
                              <span>·</span>
                              <RelativeTime date={n.createdAt} />
                            </>
                          )}
                        </span>
                      </span>
                      {conflicts.has(n.id) && (
                        <span className="text-xs text-amber-600 dark:text-amber-300">
                          {t("review")}
                        </span>
                      )}
                      <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
                    </button>
                  ))}
                  {neighbors?.length === 0 && (
                    <p className="px-3 py-4 text-sm text-muted-foreground">
                      {t("noLinks")}
                    </p>
                  )}
                </div>
              </>
            ))}
        </div>
      </section>
      {!loading && (
        <p className="mt-3 text-xs leading-5 text-muted-foreground">
          {t("help")} {length > 0 && t(semantic ? "semantic" : "legend")}{" "}
          {visible > length &&
            length > 0 &&
            t("sample", { count: length, total: visible })}
        </p>
      )}
    </>
  );
}
