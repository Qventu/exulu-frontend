import { cn } from "@/lib/utils";

import type { NavEntry } from "./nav-config";
import styles from "./nav-icon.module.css";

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
            <circle cx="84" cy="128" r="12" />
            <circle cx="128" cy="128" r="12" />
            <circle cx="172" cy="128" r="12" />
          </g>
        </>
      );
    case "projects":
      return (
        <g
          stroke="currentColor"
          strokeWidth="16"
          strokeLinejoin="round"
          strokeLinecap="round"
        >
          <path
            d="M32 208V64Q32 56 40 56H93L128 80H200Q208 80 208 88V112H68Z"
            fillOpacity={active ? 0 : 0.32}
          />
          <path
            className={styles.lid}
            d="M32 208L62 117Q64 112 70 112H232Q243 112 239 122L211 208Z"
            fillOpacity={active ? 1 : 0}
          />
        </g>
      );
    case "artifacts":
      return (
        <g
          stroke="currentColor"
          strokeWidth="16"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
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
          <g
            stroke="currentColor"
            strokeWidth="16"
            strokeLinecap="round"
            fill="none"
          >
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
    default:
      return null;
  }
}

export function NavIcon({
  entry,
  active,
}: {
  entry: NavEntry;
  active: boolean;
}) {
  const Icon = entry.icon;
  const className = cn(
    "destination-icon -mx-0.5 size-5 shrink-0",
    active || entry.id === "agents"
      ? "text-primary dark:text-violet-300"
      : "text-sidebar-foreground/80",
  );
  const weight = active ? "fill" : "duotone";

  if (entry.id === "agents") {
    return (
      <Icon
        aria-hidden="true"
        weight={weight}
        className={cn(className, styles.agents)}
      >
        {/* Match the 11.6 × 5.65 orbit. Undo the vertical compression for the dot. */}
        <g className={styles.track} transform="rotate(-37 12 12)">
          <g transform="translate(12 12) scale(1 .487)">
            <g className={styles.satellite}>
              <circle cx="11.6" cy="0" r="1.7" transform="scale(1 2.052)" />
            </g>
          </g>
        </g>
      </Icon>
    );
  }

  const parts = movingParts(entry.id, active);
  if (!parts)
    return <Icon aria-hidden="true" weight={weight} className={className} />;

  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 256 256"
      fill="currentColor"
      className={cn(className, styles.glyph)}
    >
      {parts}
    </svg>
  );
}
