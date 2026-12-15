import { fontVariables } from "@/lib/fonts";
import { STYLE_TOKEN } from "@/lib/instance-theme";
import { cn } from "@/lib/utils";

import {
  resolveTheme,
  type ThemeMode,
  type ThemeOverrides,
} from "../theme-defaults";

/** Keep thumbnails and the full sampler independent of the published style. */
export function sampleProps(
  mode: ThemeMode,
  overrides: ThemeOverrides,
  className: string,
) {
  const values = resolveTheme(mode, overrides);
  // next/font's generated family names live on the fontVariables classes.
  // Declaring the manifest fallback inline would mask the installed face.
  for (const key of ["--font-sans", "--font-serif", "--font-mono"]) {
    if (!overrides[key]?.trim()) delete values[key];
  }
  return {
    "data-preview-style": values[STYLE_TOKEN],
    "data-preview-mode": mode,
    className: cn(fontVariables, "font-sans text-foreground", className),
    style: { ...values, letterSpacing: "var(--tracking-normal)" },
  };
}
