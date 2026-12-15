import { STYLE_TOKEN } from "@/lib/instance-theme";

import type { PublishableTheme } from "./hooks";
import type { ThemeMode, ThemeOverrides } from "./theme-defaults";

interface Palette {
  // Bare HSL channels, as used by globals.css. The neutral tint is separate
  // from the brand hue so warm paper and cool ink can coexist.
  hue: number;
  primary: [light: string, dark: string];
  contrast: [light: string, dark: string];
  light?: ThemeOverrides;
  dark?: ThemeOverrides;
  shared?: ThemeOverrides;
}

function colors(palette: Palette, mode: ThemeMode): ThemeOverrides {
  const { hue, primary, contrast } = palette;
  const dark = mode === "dark";
  const tint = (light: string, night: string) =>
    `${hue} ${dark ? night : light}`;
  const ink = tint("38% 14%", "30% 94%");
  const paper = tint("42% 99%", "21% 14%");
  const edge = tint("26% 86%", "16% 26%");
  const brand = primary[dark ? 1 : 0];
  const onBrand = tint("50% 99%", "42% 9%");
  const accent = tint("53% 91%", "32% 23%");
  const secondary = tint("34% 93%", "19% 21%");

  return {
    [STYLE_TOKEN]: "standard",
    "--background": tint("38% 98%", "25% 10%"),
    "--foreground": ink,
    "--card": paper,
    "--card-foreground": ink,
    "--popover": paper,
    "--popover-foreground": ink,
    "--primary": brand,
    "--primary-foreground": onBrand,
    "--ring": brand,
    "--secondary": secondary,
    "--secondary-foreground": ink,
    "--muted": tint("30% 95%", "18% 19%"),
    "--muted-foreground": tint("15% 36%", "17% 72%"),
    "--accent": accent,
    "--accent-foreground": ink,
    "--border": edge,
    "--input": tint("22% 78%", "15% 34%"),
    "--sidebar": tint("37% 95%", "27% 8%"),
    "--sidebar-foreground": ink,
    "--sidebar-primary": brand,
    "--sidebar-primary-foreground": onBrand,
    "--sidebar-accent": accent,
    "--sidebar-accent-foreground": ink,
    "--sidebar-border": edge,
    "--chart-1": brand,
    "--chart-2": contrast[dark ? 1 : 0],
    "--chart-3": tint("55% 57%", "46% 55%"),
    "--destructive": dark ? "355 98% 78%" : "353 75% 42%",
    "--destructive-foreground": onBrand,
    ...palette.shared,
    ...palette[mode],
  };
}

function preset<const Id extends string>(id: Id, palette: Palette) {
  return {
    id,
    theme: { light: colors(palette, "light"), dark: colors(palette, "dark") },
  };
}

function special<const Id extends string>(id: Id, palette: Palette) {
  return preset(id, {
    ...palette,
    shared: { ...palette.shared, [STYLE_TOKEN]: id },
  });
}

export const PALETTES = [
  { id: "default", theme: { light: {}, dark: {} } },
  preset("ocean", {
    hue: 211,
    primary: ["214 89% 39%", "204 98% 73%"],
    contrast: ["177 76% 34%", "174 63% 60%"],
  }),
  preset("pine", {
    hue: 161,
    primary: ["162 79% 23%", "154 63% 65%"],
    contrast: ["49 80% 47%", "47 92% 70%"],
  }),
  preset("clay", {
    hue: 26,
    primary: ["15 72% 37%", "19 95% 73%"],
    contrast: ["184 56% 32%", "177 51% 64%"],
  }),
  preset("orchid", {
    hue: 281,
    primary: ["278 60% 41%", "279 90% 79%"],
    contrast: ["16 91% 61%", "22 94% 69%"],
  }),
  preset("rose", {
    hue: 338,
    primary: ["337 72% 38%", "338 90% 77%"],
    contrast: ["236 57% 55%", "233 95% 79%"],
  }),
  preset("honey", {
    hue: 44,
    primary: ["34 93% 30%", "43 97% 62%"],
    contrast: ["224 47% 47%", "216 83% 75%"],
    light: { "--chart-3": "43 94% 56%", "--accent": "44 96% 86%" },
  }),
  preset("graphite", {
    hue: 220,
    primary: ["220 14% 21%", "215 14% 89%"],
    contrast: ["221 11% 53%", "218 10% 54%"],
    light: { "--chart-3": "215 9% 69%", "--accent": "214 11% 89%" },
    dark: { "--chart-3": "215 9% 38%", "--accent": "215 9% 22%" },
  }),
] as const;

export const SPECIAL_THEMES = [
  special("terminal", {
    hue: 143,
    primary: ["148 92% 20%", "138 93% 65%"],
    contrast: ["33 94% 39%", "42 100% 67%"],
    shared: {
      "--radius": "0px",
      "--font-sans": "var(--font-mono)",
      "--tracking-normal": "-0.03em",
    },
    light: {
      "--background": "123 33% 95%",
      "--sidebar": "129 29% 90%",
      "--border": "140 28% 60%",
    },
    dark: {
      "--background": "146 45% 5%",
      "--foreground": "137 71% 81%",
      "--sidebar": "144 42% 4%",
      "--border": "140 45% 27%",
    },
  }),
  special("starship", {
    hue: 236,
    primary: ["251 54% 40%", "33 100% 72%"],
    contrast: ["23 96% 60%", "253 95% 80%"],
    shared: { "--radius": "1rem", "--tracking-normal": "0em" },
    light: { "--sidebar-accent": "31 100% 80%", "--chart-3": "3 77% 66%" },
    dark: {
      "--background": "239 35% 6%",
      "--sidebar": "238 34% 5%",
      "--sidebar-accent": "250 45% 33%",
      "--chart-3": "6 92% 72%",
    },
  }),
  special("glass", {
    hue: 214,
    primary: ["224 82% 40%", "197 99% 78%"],
    contrast: ["313 71% 61%", "301 90% 80%"],
    shared: {
      "--radius": "1.1rem",
      "--font-sans":
        "-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
    },
    light: {
      "--background": "212 84% 95%",
      "--sidebar": "211 77% 92%",
      "--muted-foreground": "218 35% 30%",
    },
    dark: {
      "--background": "228 52% 12%",
      "--muted-foreground": "216 60% 84%",
    },
  }),
  special("sketch", {
    hue: 43,
    primary: ["217 70% 35%", "201 87% 72%"],
    contrast: ["7 76% 50%", "9 97% 76%"],
    shared: { "--radius": ".45rem", "--tracking-normal": "0em" },
    light: {
      "--background": "46 67% 96%",
      "--sidebar": "43 54% 92%",
      "--border": "33 16% 55%",
      "--sidebar-accent": "48 95% 76%",
    },
    dark: {
      "--background": "208 15% 15%",
      "--sidebar": "209 15% 12%",
      "--border": "36 24% 54%",
    },
  }),
  special("memphis", {
    hue: 258,
    primary: ["255 76% 43%", "264 98% 82%"],
    contrast: ["348 98% 66%", "348 99% 72%"],
    shared: {
      "--radius": ".8rem",
      "--chart-3": "44 99% 59%",
      "--chart-4": "170 77% 42%",
    },
    light: {
      "--background": "42 100% 97%",
      "--sidebar": "260 100% 96%",
      "--sidebar-accent": "166 73% 80%",
    },
    dark: { "--sidebar-accent": "170 72% 19%" },
  }),
  special("brutalist", {
    hue: 228,
    primary: ["231 86% 46%", "68 98% 61%"],
    contrast: ["337 93% 73%", "337 90% 71%"],
    shared: { "--radius": ".25rem", "--chart-3": "67 93% 57%" },
    light: {
      "--background": "48 71% 96%",
      "--sidebar": "66 94% 78%",
      "--sidebar-accent": "338 88% 82%",
      "--border": "225 30% 19%",
      "--input": "225 30% 19%",
    },
    dark: { "--border": "228 18% 71%", "--input": "228 18% 71%" },
  }),
  special("soft", {
    hue: 220,
    primary: ["222 60% 36%", "205 90% 79%"],
    contrast: ["170 62% 36%", "168 54% 67%"],
    shared: { "--radius": "1rem" },
    light: {
      "--background": "218 34% 92%",
      "--sidebar": "218 34% 92%",
      "--card": "218 34% 92%",
      "--secondary": "218 34% 92%",
      "--muted-foreground": "220 20% 33%",
    },
    dark: {
      "--background": "221 22% 18%",
      "--sidebar": "221 22% 18%",
      "--card": "221 22% 18%",
      "--secondary": "221 22% 18%",
    },
  }),
] as const;

export type ThemePreset =
  (typeof PALETTES)[number] | (typeof SPECIAL_THEMES)[number];

export function themesEqual(a: PublishableTheme, b: PublishableTheme): boolean {
  const recordsEqual = (x: ThemeOverrides, y: ThemeOverrides) => {
    const xKeys = Object.keys(x);
    return (
      xKeys.length === Object.keys(y).length &&
      xKeys.every((key) => x[key] === y[key])
    );
  };
  return recordsEqual(a.light, b.light) && recordsEqual(a.dark, b.dark);
}

export function matchingPreset(theme: PublishableTheme) {
  return [...PALETTES, ...SPECIAL_THEMES].find((item) =>
    themesEqual(theme, item.theme),
  );
}

// A first look at the two screen-inspired styles is most recognizable in
// dark mode. An explicit choice in the preview always takes precedence.
export function preferredMode(id?: ThemePreset["id"]): ThemeMode {
  return id === "terminal" || id === "starship" ? "dark" : "light";
}
