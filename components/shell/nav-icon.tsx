import type { AnimationEvent } from "react";

import { cn } from "@/lib/utils";

import type { NavEntry } from "./nav-config";
import styles from "./nav-icon.module.css";

const outline = {
  stroke: "currentColor",
  strokeWidth: 16,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  fill: "none",
} as const;

// Parts of the Phosphor artwork are separate shapes here so that, for example,
// only the typing dots move. See PHOSPHOR-LICENSE for the original artwork.
function movingParts(id: string, active: boolean) {
  const ink = active ? "hsl(var(--sidebar-accent))" : "currentColor";
  const tint = active ? 1 : 0.32;
  switch (id) {
    case "chat":
      return (
        <>
          <path
            d="M224 128a96 96 0 0 1-144.07 83.11l-37.39 12.47a8 8 0 0 1-10.12-10.12l12.47-37.39A96 96 0 1 1 224 128Z"
            stroke="currentColor"
            strokeWidth="16"
            strokeLinejoin="round"
            fillOpacity={tint}
          />
          <g className={styles.dots} fill={ink}>
            <circle cx="80" cy="128" r="14" />
            <circle cx="128" cy="128" r="14" />
            <circle cx="176" cy="128" r="14" />
          </g>
        </>
      );
    case "projects":
      return (
        <g {...outline} fill="currentColor">
          <path
            d="M32 208V64Q32 56 40 56H93L128 80H200Q208 80 208 88V208Z"
            fillOpacity={active ? 0 : 0.32}
          />
          <path
            className={styles.lid}
            d="M32 208L62 117Q64 112 70 112H232Q243 112 239 122L211 208Z"
            fill={active ? "currentColor" : "hsl(var(--sidebar))"}
          />
        </g>
      );
    case "artifacts":
      return (
        <g {...outline} fill="currentColor">
          <path className={styles.bottom} fill="none" d="M32 176l96 56 96-56" />
          <path className={styles.middle} fill="none" d="M32 128l96 56 96-56" />
          <path
            className={styles.top}
            fillOpacity={tint}
            d="M224 80l-96 56-96-56 96-56Z"
          />
        </g>
      );
    case "knowledge":
      return (
        <>
          <path
            d="M24 56H96Q128 56 128 88Q128 56 160 56H232V200H160Q128 200 128 232Q128 200 96 200H24Z"
            stroke="currentColor"
            strokeWidth="16"
            strokeLinejoin="round"
            fillOpacity={active ? 1 : 0}
          />
          <path
            className={styles.page}
            fill={ink}
            opacity={active ? 0 : 0.32}
            d="M232 56V200H160Q128 200 128 232V88Q128 56 160 56Z"
          />
          <path
            d={active ? "M128 64V168" : "M128 88V232"}
            stroke={ink}
            strokeWidth="16"
            strokeLinecap="round"
          />
          <g className={styles.lines} fill={ink}>
            <rect x="152" y="88" width="56" height="16" rx="8" />
            <rect x="152" y="120" width="56" height="16" rx="8" />
            <rect x="152" y="152" width="56" height="16" rx="8" />
          </g>
        </>
      );
    case "routines":
      return (
        <>
          <circle cx="128" cy="128" r={active ? 72 : 96} opacity={tint} />
          <g {...outline}>
            <path d="M224 136A96 96 0 1 1 120 32" />
            <path stroke={ink} d="M128 128H176" />
            <path className={styles.hand} stroke={ink} d="M128 128V76" />
          </g>
          <g className={styles.ticks}>
            <circle cx="160" cy="36" r="12" />
            <circle cx="196" cy="60" r="12" />
            <circle cx="220" cy="96" r="12" />
          </g>
        </>
      );
    case "transcripts":
      return (
        <g {...outline}>
          <path d="M48 120V40Q48 32 56 32H152L208 88V216Q208 224 200 224H168" />
          <path
            d="M152 32V88H208ZM48 160H72L96 136V224L72 200H48Z"
            fill="currentColor"
            fillOpacity={tint}
          />
          <path className={styles.echo} d="M128 152Q160 180 128 208" />
        </g>
      );
    case "prompts":
      return (
        <g {...outline}>
          <path d="M128 40H48Q40 40 40 48V208Q40 216 48 216H208Q216 216 216 208V128" />
          <path
            className={styles.pencil}
            d="M96 160V128L192 32L224 64L128 160ZM168 56L200 88"
            fill="currentColor"
            fillOpacity={tint}
          />
        </g>
      );
    case "feedback":
      return (
        <g {...outline}>
          <path
            className={styles.letter}
            d="M40 160V48Q40 40 48 40H208Q216 40 216 48V160Z"
            fill="currentColor"
            fillOpacity={tint}
          />
          <path
            d="M24 160H80L104 188H152L176 160H232V200Q232 216 216 216H40Q24 216 24 200Z"
            fill="currentColor"
            fillOpacity={active ? 1 : 0}
          />
        </g>
      );
    case "evals":
      return (
        <g {...outline}>
          <path
            d="M32 216V48H224V216L192 200L160 216L128 200L96 216L64 200Z"
            fill="currentColor"
            fillOpacity={tint}
          />
          <path d="M64 160L96 96L128 160M76 144H116" stroke={ink} />
          <path
            className={styles.plus}
            d="M144 128H192M168 104V152"
            stroke={ink}
          />
        </g>
      );
    case "explorer":
      return (
        <g {...outline}>
          <path
            d="M64 88H192L240 128L192 168H64L16 128Z"
            fill="currentColor"
            fillOpacity={active ? 0 : tint}
            stroke="none"
          />
          <path className={styles.left} d="M64 88L16 128L64 168" />
          <path className={styles.right} d="M192 88L240 128L192 168" />
          <path d="M160 40L96 216" strokeWidth={active ? 24 : 16} />
        </g>
      );
    case "users":
      return (
        <g {...outline} fill="currentColor" fillOpacity={tint}>
          <g className={styles.left}>
            <circle cx="64" cy="88" r="32" />
            <path d="M16 152Q36 120 64 120" fill="none" />
          </g>
          <g className={styles.right}>
            <circle cx="192" cy="88" r="32" />
            <path d="M240 152Q220 120 192 120" fill="none" />
          </g>
          <g className={styles.person}>
            <circle cx="128" cy="144" r="40" />
            <path d="M64 216Q128 152 192 216" fill="none" />
          </g>
        </g>
      );
    case "models":
      return (
        <g {...outline}>
          <path d="M88 24V48M128 24V48M168 24V48M88 208V232M128 208V232M168 208V232M24 88H48M24 128H48M24 168H48M208 88H232M208 128H232M208 168H232" />
          <rect
            x="48"
            y="48"
            width="160"
            height="160"
            rx="8"
            fill="currentColor"
            fillOpacity={tint}
          />
          <rect
            className={styles.core}
            x="96"
            y="96"
            width="64"
            height="64"
            stroke={ink}
          />
        </g>
      );
    case "budgets":
      return (
        <g {...outline}>
          <path
            className={styles.bill}
            d="M40 56Q40 40 56 40H192V72H56Q40 72 40 56Z"
          />
          <path
            d="M40 56Q40 72 56 72H216Q224 72 224 80V192Q224 200 216 200H56Q40 200 40 184Z"
            fill="currentColor"
            fillOpacity={tint}
          />
          <circle cx="180" cy="136" r="12" stroke="none" fill={ink} />
        </g>
      );
    case "analytics":
      return (
        <g {...outline}>
          <g
            className={styles.bars}
            fill="currentColor"
            fillOpacity={active ? 1 : 0}
          >
            <rect x="48" y="136" width="48" height="72" />
            <rect x="96" y="88" width="56" height="120" />
            <rect x="152" y="40" width="56" height="168" fillOpacity={tint} />
          </g>
          <path d="M32 208H224" />
        </g>
      );
    case "companion":
      return (
        <g {...outline}>
          <circle
            cx="128"
            cy="128"
            r="96"
            fill="currentColor"
            fillOpacity={tint}
          />
          <path stroke={ink} d="M40 96H216M40 160H216" />
          <path
            className={styles.meridian}
            stroke={ink}
            d="M128 32C72 80 72 176 128 224C184 176 184 80 128 32Z"
          />
        </g>
      );
    case "session-optimization":
      return (
        <g {...outline}>
          <path
            d="M24 184V152A104 104 0 0 1 232 152V184Z"
            fill="currentColor"
            fillOpacity={tint}
          />
          <path stroke={ink} d="M32 136H56M128 48V72M200 136H224" />
          <path className={styles.needle} stroke={ink} d="M120 176L168 96" />
        </g>
      );
    case "send-feedback":
      return (
        <>
          <path
            {...outline}
            d="M32 48H224V192H152L128 232L104 192H32Z"
            fill="currentColor"
            fillOpacity={tint}
          />
          <g className={styles.dots} fill={ink}>
            <circle cx="80" cy="120" r="12" />
            <circle cx="128" cy="120" r="12" />
            <circle cx="176" cy="120" r="12" />
          </g>
        </>
      );
    default:
      return null;
  }
}

export function NavIcon({
  entry,
  active,
  onFinish,
}: {
  entry: NavEntry;
  active: boolean;
  onFinish: () => void;
}) {
  const Icon = entry.icon;
  const weight = active ? "fill" : "duotone";
  const props = {
    "aria-hidden": true,
    "data-icon": entry.id,
    className: cn(
      "destination-icon -mx-0.5 size-5 shrink-0",
      styles.glyph,
      active || entry.id === "agents"
        ? "text-primary dark:text-violet-300"
        : "text-sidebar-foreground/80",
    ),
    onAnimationEnd: (event: AnimationEvent<SVGSVGElement>) => {
      // Only the outer animation spans the entire gesture. Individual parts
      // (e.g. the first typing dot) finish earlier and bubble their events.
      if (event.target === event.currentTarget) onFinish();
    },
  };

  if (entry.id === "agents") {
    return (
      <Icon {...props} weight={weight}>
        {/* Match the 11.6 × 5.65 orbit. Undo the vertical compression for the dot. */}
        <g className={styles.track} transform="rotate(-37 12 12)">
          <g transform="translate(12 12) scale(1 .487)">
            <g className={styles.satellite}>
              <circle cx="11.6" cy="0" r="2.35" transform="scale(1 2.052)" />
            </g>
          </g>
        </g>
      </Icon>
    );
  }

  if (entry.id === "token") {
    return (
      <Icon {...props} weight={weight}>
        <rect
          className={styles.scanner}
          x="2"
          y="115"
          width="252"
          height="26"
          rx="13"
        />
      </Icon>
    );
  }

  const parts = movingParts(entry.id, active);
  if (!parts) return <Icon {...props} weight={weight} />;

  return (
    <svg {...props} viewBox="0 0 256 256" fill="currentColor">
      <g>{parts}</g>
    </svg>
  );
}
