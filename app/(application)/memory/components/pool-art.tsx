"use client";

import { memo, useId } from "react";

// A stable motif for each pool, also used at thumbnail size in the picker.
// All geometry is deterministic so SSR and hydration draw identical paths.
const palettes = [
  ["#88d8ff", "#9c8bff", "#ed96de"],
  ["#79f8cf", "#51abcd", "#b0b4ff"],
  ["#ffcea8", "#f887aa", "#b697ff"],
  ["#d0ed94", "#49dfcf", "#62b2f6"],
  ["#f2a0ed", "#9181fb", "#64d5fa"],
] as const;

export function poolSeed(key: string) {
  return Array.from(key).reduce(
    (n, c) => (Math.imul(n, 31) + c.charCodeAt(0)) >>> 0,
    7,
  );
}

export const PoolArt = memo(function PoolArt({
  name,
  small = false,
}: {
  name: string;
  small?: boolean;
}) {
  const uid = useId().replace(/:/g, "");
  const seed = poolSeed(name.trim().toLowerCase());
  const [a, b, c] = palettes[seed % palettes.length];
  const count = small ? 16 : 56;
  const phase = (seed % 13) * 0.11;
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      className="pointer-events-none size-full select-none overflow-visible"
      viewBox="0 0 220 176"
      fill="none"
    >
      <defs>
        <linearGradient id={uid + "ink"} x1="0%" y1="0%" x2="95%" y2="95%">
          <stop stopColor={a} />
          <stop offset=".48" stopColor={b} />
          <stop offset="1" stopColor={c} />
        </linearGradient>
        <radialGradient id={uid + "glow"}>
          <stop stopColor={b} stopOpacity=".26" />
          <stop offset="1" stopColor={b} stopOpacity="0" />
        </radialGradient>
      </defs>
      <ellipse cx="110" cy="88" rx="157" ry="134" fill={`url(#${uid}glow)`} />
      <g transform={`translate(110 88) rotate(${-32 + (seed % 35)})`}>
        {!small && (
          <g stroke={b} opacity=".35" strokeWidth=".7">
            <ellipse rx="105" ry="82" strokeDasharray="1 5" />
            <ellipse rx="134" ry="104" strokeDasharray="1 6" />
            <ellipse rx="161" ry="123" strokeDasharray="1 8" />
          </g>
        )}
        {Array.from({ length: count }, (_, i) => {
          const u = i / count,
            theta = Math.PI * 2 * u;
          // Trig results can differ in the last decimal across JS engines.
          const cx = (28 * Math.cos(theta)).toFixed(3);
          const cy = (23 * Math.sin(theta)).toFixed(3);
          const rx = (47 + 9 * Math.sin(theta * 2 + phase)).toFixed(3);
          const ry = (29 + 12 * Math.cos(theta * 3 + phase)).toFixed(3);
          return (
            <ellipse
              key={i}
              cx={cx}
              cy={cy}
              rx={rx}
              ry={ry}
              transform={`rotate(${u * 360 + phase * 24} ${cx} ${cy})`}
              stroke={`url(#${uid}ink)`}
              strokeWidth={small ? 3.5 : 1.04}
              opacity={small ? 1 : 0.76}
            />
          );
        })}
        {!small &&
          [
            [-101, -22],
            [86, 47],
            [51, -74],
            [-45, 74],
            [118, -49],
            [-129, 28],
          ].map(([x, y], i) => (
            <g key={i} transform={`translate(${x} ${y})`}>
              <circle r="5" fill={i % 2 ? a : c} opacity=".12" />
              <circle r={i % 3 === 0 ? 2 : 1.3} fill={i % 2 ? a : c} />
            </g>
          ))}
      </g>
    </svg>
  );
});
