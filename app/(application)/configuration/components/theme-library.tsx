"use client";

import { Check } from "@/components/icons";
import { useTranslations } from "next-intl";

import { cn } from "@/lib/utils";

import type { ThemeMode } from "../theme-defaults";
import {
  PALETTES,
  SPECIAL_THEMES,
  preferredMode,
  type ThemePreset,
} from "../theme-presets";
import { sampleProps } from "./theme-sample";
import styles from "./theme-library.module.css";

interface LibraryProps {
  selected?: ThemePreset;
  mode?: ThemeMode;
  disabled: boolean;
  onSelect: (preset: ThemePreset) => void;
}

export function ThemeLibrary({
  selected,
  mode,
  disabled,
  onSelect,
}: LibraryProps) {
  const t = useTranslations("configuration.library");

  return (
    <div className={styles.library}>
      {(["palettes", "styles"] as const).map((group) => (
        <section key={group} aria-label={t(group)}>
          <h2 className="mb-3 text-sm font-semibold">{t(group)}</h2>
          <div className={styles.grid}>
            {(group === "palettes" ? PALETTES : SPECIAL_THEMES).map(
              (preset) => {
                const active = selected?.id === preset.id;
                const sampleMode = mode ?? preferredMode(preset.id);
                return (
                  <button
                    key={preset.id}
                    type="button"
                    disabled={disabled}
                    aria-pressed={active}
                    onClick={() => onSelect(preset)}
                    className={cn(
                      styles.tile,
                      "flex min-w-0 flex-col overflow-hidden rounded-xl border bg-card text-left text-card-foreground transition-colors",
                      "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
                      "disabled:cursor-wait disabled:opacity-60",
                      active
                        ? "border-primary ring-1 ring-primary"
                        : "hover:border-foreground/50",
                    )}
                  >
                    <span
                      aria-hidden="true"
                      {...sampleProps(
                        sampleMode,
                        preset.theme[sampleMode],
                        "block w-full overflow-hidden bg-background",
                      )}
                    >
                      {group === "palettes" ? (
                        <Swatches />
                      ) : (
                        <Miniature terminal={preset.id === "terminal"} />
                      )}
                    </span>
                    <span
                      className={cn(
                        styles.label,
                        "flex min-h-10 w-full flex-1 items-center justify-between gap-1 px-2.5 py-2 text-[13px] font-medium leading-tight [overflow-wrap:anywhere]",
                      )}
                    >
                      {t(`names.${preset.id}`)}
                      {active && (
                        <span className="flex size-4 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
                          <Check
                            aria-hidden
                            className="size-3"
                            strokeWidth={3}
                          />
                        </span>
                      )}
                    </span>
                  </button>
                );
              },
            )}
          </div>
        </section>
      ))}
    </div>
  );
}

function Swatches() {
  return (
    <span className="flex h-10">
      {[
        "--foreground",
        "--primary",
        "--chart-3",
        "--accent",
        "--background",
      ].map((key) => (
        <span
          key={key}
          className="flex-1"
          style={{ backgroundColor: `hsl(var(${key}))` }}
        />
      ))}
    </span>
  );
}

// A scaled-down window using the same shell and component treatments as the
// workspace. Decorative only — the button's name comes from its visible label.
function Miniature({ terminal }: { terminal: boolean }) {
  return (
    <span data-shell="workspace" className={styles.scene}>
      <span data-theme-panel="" className={styles.window}>
        <span data-shell="top-bar" className={styles.bar}>
          <span />
          <span />
          <span />
        </span>
        <span className={styles.content}>
          <span
            data-theme-heading={terminal ? undefined : ""}
            className={styles.sample}
          >
            {terminal ? ">_" : "Aa"}
          </span>
          <span className={styles.lines}>
            <span />
            <span />
            <span data-theme-button="default" className="bg-primary" />
          </span>
        </span>
      </span>
    </span>
  );
}
