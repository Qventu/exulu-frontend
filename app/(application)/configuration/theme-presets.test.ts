import { describe, expect, it } from "vitest";

import { instanceThemeCss, STYLE_TOKEN } from "@/lib/instance-theme";
import de from "@/messages/de.json";
import en from "@/messages/en.json";

import { parseCssTheme } from "./components/import-css-dialog";
import {
  buildThemeCss,
  KNOWN_TOKEN_NAMES,
  resolveTheme,
} from "./theme-defaults";
import { matchingPreset, PALETTES, SPECIAL_THEMES } from "./theme-presets";

// The presets use bare HSL triplets. Check the actual sRGB contrast, including
// primary as a text color (links) and as a fill (buttons).
function luminance(hsl: string) {
  const [hue, saturation, lightness] = hsl.split(" ").map(parseFloat);
  const light = lightness / 100;
  const amplitude = (saturation / 100) * Math.min(light, 1 - light);
  function channel(offset: number) {
    const k = (offset + hue / 30) % 12;
    const c = light - amplitude * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }
  return 0.2126 * channel(0) + 0.7152 * channel(8) + 0.0722 * channel(4);
}

describe("IMP theme library", () => {
  const all = [...PALETTES, ...SPECIAL_THEMES];

  it("preserves shared variables and installed fonts on existing manual themes", () => {
    const css = instanceThemeCss({
      light: { "--tenant-accent": "coral", "--font-sans": "Example" },
      dark: { "--background": "0 0% 10%" },
    });
    expect(css).toContain("html:root { --tenant-accent: coral;");
    expect(css).toContain("html:root.dark { --background: 0 0% 10%; }");
    expect(css).not.toContain(" body {");
  });

  it("isolates edits to each mode of a library theme", () => {
    for (const { theme } of all.slice(1)) {
      expect(instanceThemeCss(theme)).toContain("html:root:not(.dark) {");
    }
    expect(instanceThemeCss(SPECIAL_THEMES[0].theme)).toContain(
      "html:root.dark body { --font-sans: var(--font-mono); }",
    );
  });

  it("recognizes saved presets by value and treats edited presets as custom", () => {
    for (const preset of all) {
      expect(matchingPreset(structuredClone(preset.theme))).toBe(preset);
      expect(en.configuration.library.names[preset.id]).toBeTruthy();
      expect(de.configuration.library.names[preset.id]).toBeTruthy();
      expect(
        matchingPreset({
          ...preset.theme,
          dark: { ...preset.theme.dark, "--extra": "red" },
        }),
      ).toBeUndefined();
    }
    expect(matchingPreset({ light: {}, dark: {} })?.id).toBe("default");
  });

  it.each(all)(
    "round-trips both modes of $id via stored CSS",
    ({ id, theme }) => {
      const light = resolveTheme("light", theme.light);
      const dark = resolveTheme("dark", theme.dark);
      expect(parseCssTheme(buildThemeCss(light, dark))).toEqual({
        light,
        dark,
      });
      for (const mode of ["light", "dark"] as const) {
        expect(
          Object.keys(theme[mode]).every((key) => KNOWN_TOKEN_NAMES.has(key)),
        ).toBe(true);
        const style = SPECIAL_THEMES.some((item) => item.id === id)
          ? id
          : "standard";
        expect(resolveTheme(mode, theme[mode])[STYLE_TOKEN]).toEqual(style);
      }
    },
  );

  it.each(all.slice(1))("$id has readable text in each mode", ({ theme }) => {
    for (const mode of ["light", "dark"] as const) {
      const vars = resolveTheme(mode, theme[mode]);
      for (const [text, background] of [
        ["foreground", "background"],
        ["muted-foreground", "background"],
        ["muted-foreground", "muted"],
        ["primary", "background"],
        ["primary-foreground", "primary"],
        ["card-foreground", "card"],
        ["secondary-foreground", "secondary"],
        ["sidebar-foreground", "sidebar"],
        ["sidebar-accent-foreground", "sidebar-accent"],
        ["destructive-foreground", "destructive"],
      ]) {
        const a = luminance(vars[`--${text}`]);
        const b = luminance(vars[`--${background}`]);
        const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
        expect(
          ratio,
          `${mode} ${text} on ${background}`,
        ).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
});
