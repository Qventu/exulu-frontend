"use client";

import { useId, useLayoutEffect, useRef, type CSSProperties } from "react";
import { useTranslations } from "next-intl";
import { milestones, reachedStop, type Snapshot } from "./adoption";

const stops = [
  { x: 133, y: 246, approach: "C80 256 99 250 133 246" },
  {
    x: 419,
    y: 201,
    approach:
      "C184 245 161 232 253 239 S299 217 356 217 Q391 216 409 204 L419 201",
  },
  {
    x: 722,
    y: 147,
    approach:
      "C465 205 478 191 506 189 S574 184 598 177 C650 159 676 176 664 161 Q658 152 722 147",
  },
  {
    x: 1032,
    y: 81,
    approach:
      "C802 144 766 124 795 121 S887 120 894 110 C906 91 855 108 909 98 Q995 90 1032 81",
  },
];
const trailStops = [{ x: 55, y: 260 }, ...stops];

function Climber() {
  return (
    <svg className="climber" viewBox="0 0 74 84" aria-hidden="true">
      <g className="hike">
        <path
          d="M37 24l16 16 11-8"
          stroke="#a53b29"
          strokeLinecap="round"
          strokeWidth="8"
          fill="none"
        />
        <path d="M65 28 62 70" stroke="#253449" strokeWidth="2.6" />
        <g className="back-leg">
          <path fill="#132738" d="M24 42 39 44 31 64 14 79 9 73 22 58Z" />
          <path fill="#304e59" d="m23 49 6 3-4 9-12 12 9-15Z" />
          <path fill="#462632" d="m9 69 9 7 3 6H8l-5-7Z" />
          <path fill="#ffb331" d="m8 69 3-2 8 7-2 3Z" />
        </g>
        <g className="front-leg">
          <path fill="#20354b" d="m26 40 14 2 15 11-4 20h-8l1-15-17-6Z" />
          <path fill="#425d6b" d="m34 45 14 8-7-1-12-5Z" />
          <path fill="#301f30" d="M42 70h10l2 3 6 2v4H41Z" />
          <path fill="#ffb331" d="M43 69h9v3h-9Z" />
        </g>
        <g className="jacket">
          <path fill="#a93024" d="m20 46 8-26 8-4 9 7 1 11-5 15Z" />
          <path fill="#ff511f" d="m21 41 5-17 9-8 9 7-2 10-7 11Z" />
          <path fill="#e43724" d="m35 14 1 9-13 1 2-8Z" />
          <path fill="#193647" d="M22 18Q28 9 34 21l-9 23-19-4 5-21Z" />
          <path fill="#2d6971" d="M11 20h12l-3 15-13-1Z" />
          <path fill="#f3ac3a" d="m9 25 14 3-1 3-13-3Z" />
          <path fill="#fd9c31" d="M14 9 29 12 27 19 10 16Z" />
          <circle cx="12" cy="13" r="4.5" fill="#ffcb4b" />
          <path fill="#17303b" d="m37 18-3-7 5-7 12 5-4 13Z" />
          <path fill="#f89f65" d="m41 10 11 1 1 7-2 1-2 4-9-3Z" />
          <path fill="#ffac23" d="M33 12Q34-1 45 1q8 2 8 11l-2 2-17-1Z" />
          <path fill="#ffe479" d="M35 9q2-9 12-6l-7 2-2 5Z" />
          <path fill="#182939" d="m41 11 14 1-2 5-10-1Z" />
          <path d="m44 12 5 1-3 2h-2Z" fill="#94d3c9" />
          <path fill="#db3824" d="m30 19 10-2 10 6-5 6-11-3Z" />
          <path fill="#ffbd3c" d="m35 15 13 6-2 3-13-5Z" />
          <path
            fill="none"
            stroke="#61222b"
            strokeWidth="2"
            d="m37 23-5 10 5 11 5 1"
          />
          <g className="pole">
            <path d="m56 33-5 47" stroke="#1b2633" strokeWidth="2.6" />
            <path fill="#ffab23" d="M53 51h2l-1 9h-2Z" />
            <path
              d="m37 27 4 14 13-4"
              fill="none"
              stroke="#fc702b"
              strokeWidth="9"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
            <path d="M39 39l13-3" stroke="#ffb440" strokeWidth="2.5" />
            <circle cx="56" cy="37" r="4.5" fill="#1e3341" />
            <circle cx="64" cy="33" r="4" fill="#173040" />
          </g>
        </g>
      </g>
    </svg>
  );
}

function position({ x, y }: { x: number; y: number }) {
  return { "--x": `${x / 12}%`, "--y": `${y / 3.6}%` } as CSSProperties;
}

export function Mountain({
  current,
  index,
  select,
}: {
  current: Snapshot;
  index: number;
  select: (index: number) => void;
}) {
  const t = useTranslations("analytics.journey");
  const trail = useId();
  const route = useRef<SVGGElement>(null);
  const traveller = useRef<HTMLDivElement>(null);
  const stage = reachedStop(current) + 1;
  const previous = useRef(stage);
  const touch = useRef<{ x: number; y: number } | null>(null);
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  useLayoutEffect(() => {
    const from = previous.current;
    previous.current = stage;
    const figure = traveller.current;
    if (
      !figure?.animate ||
      !route.current ||
      from === stage ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      return;
    const paths = Array.from(route.current.querySelectorAll("path")).slice(
      Math.min(from, stage),
      Math.max(from, stage),
    );
    const frames = paths.flatMap((path) => {
      const length = path.getTotalLength();
      return Array.from({ length: 33 }, (_, i) => {
        const { x, y } = path.getPointAtLength((i * length) / 32);
        return { transform: `translate(${x / 12}%,${y / 3.6}%)` };
      });
    });
    figure.classList.add("walking");
    figure.classList.toggle("descending", from > stage);
    const walk = figure.animate(from > stage ? frames.reverse() : frames, {
      duration: 820 + 230 * (paths.length - 1),
      easing: "cubic-bezier(.36,0,.24,1)",
    });
    walk.onfinish = () => figure.classList.remove("walking");
    return () => {
      walk.cancel();
      figure.classList.remove("walking");
    };
  }, [stage]);

  return (
    <div
      className="landscape"
      style={position(stops[index])}
      onTouchStart={(e) => {
        const p = e.touches[0];
        touch.current =
          e.touches.length === 1 ? { x: p.clientX, y: p.clientY } : null;
      }}
      onTouchEnd={(e) => {
        const start = touch.current;
        touch.current = null;
        if (!start) return;
        const p = e.changedTouches[0],
          dx = p.clientX - start.x;
        if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(p.clientY - start.y))
          select(index + (dx < 0 ? 1 : -1));
      }}
    >
      <div className="terrain">
        <svg className="route" viewBox="0 0 1200 360" aria-hidden="true">
          <defs>
            <g ref={route} id={trail}>
              {stops.map(({ approach }, i) => (
                <path
                  key={i}
                  d={`M${trailStops[i].x} ${trailStops[i].y} ${approach}`}
                />
              ))}
            </g>
          </defs>
          <use
            href={`#${trail}`}
            stroke="#413545"
            strokeOpacity=".58"
            strokeWidth="9"
          />
          <use
            href={`#${trail}`}
            stroke="#fff9cd"
            strokeDasharray="6 9"
            strokeWidth="4"
          />
        </svg>
        <div
          className="traveller"
          ref={traveller}
          style={position(trailStops[stage])}
        >
          <Climber />
        </div>
        {stops.map((stop, i) => {
          const key = milestones[i];
          return (
            <button
              key={key}
              className="stop"
              ref={(el) => {
                buttons.current[i] = el;
              }}
              style={position(stop)}
              aria-pressed={i === index}
              aria-current={i + 1 === stage ? "step" : undefined}
              aria-controls="chapter"
              tabIndex={i === index ? 0 : -1}
              onClick={() => select(i)}
              onKeyDown={(e) => {
                const next = (
                  {
                    ArrowLeft: i - 1,
                    ArrowRight: i + 1,
                    Home: 0,
                    End: 3,
                  } as Record<string, number>
                )[e.key];
                if (next === undefined) return;
                e.preventDefault();
                if (buttons.current[next]) {
                  select(next);
                  buttons.current[next]?.focus({ preventScroll: true });
                }
              }}
            >
              <span className="pin" />
              <span className="stop-name">
                <b>{current.value(key) ?? "—"}</b> {t(key)}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
