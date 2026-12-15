import type { ThemeConfig } from "@/lib/api/config";

// A normal theme variable keeps the style alongside its editable colors, also
// through the studio's CSS export/import. Only bundled CSS implements effects.
export const STYLE_TOKEN = "--imp-style";
export const THEME_STYLE_ID = "imp-instance-theme";

export function themeAttributes({ light, dark }: ThemeConfig) {
  return {
    "data-imp-light": light?.[STYLE_TOKEN],
    "data-imp-dark": dark?.[STYLE_TOKEN],
  };
}

/** Both the server-rendered style and a publish use this exact stylesheet. */
export function instanceThemeCss({ light, dark }: ThemeConfig) {
  // Older manual themes use :root for shared variables and .dark for
  // overrides. Preserve that cascade and the installed fonts for those
  // instances. Library themes supply two independently editable modes.
  const paired = Boolean(light?.[STYLE_TOKEN] || dark?.[STYLE_TOKEN]);

  function block(selector: string, values?: Record<string, string>) {
    const declarations = Object.entries(values ?? {}).filter(
      ([key, value]) =>
        /^--[\w-]+$/.test(key) && typeof value === "string" && value.trim(),
    );
    if (!declarations.length) return "";

    const rules = declarations.map(([key, value]) => `${key}: ${value};`);
    const css = `${selector} { ${rules.join(" ")} }`;
    if (!paired) return css;

    // next/font declares its variables on body. Explicit theme fonts need to
    // win there too, including var(--font-mono) referring to the loaded face.
    const fonts = declarations
      .filter(([key]) =>
        ["--font-sans", "--font-serif", "--font-mono"].includes(key),
      )
      .map(([key, value]) => `${key}: ${value};`);
    return fonts.length
      ? `${css}\n${selector} body { ${fonts.join(" ")} }`
      : css;
  }

  return [
    block(paired ? "html:root:not(.dark)" : "html:root", light),
    block("html:root.dark", dark),
  ]
    .join("\n")
    .replaceAll("<", "\\3c ");
}

export function applyThemeToDocument(theme: ThemeConfig) {
  if (typeof document === "undefined") return;
  for (const [name, value] of Object.entries(themeAttributes(theme))) {
    if (value) document.documentElement.setAttribute(name, value);
    else document.documentElement.removeAttribute(name);
  }
  // Replace the server tag itself so removed custom properties cannot linger.
  let tag = document.getElementById(THEME_STYLE_ID);
  if (!tag) {
    tag = document.createElement("style");
    tag.id = THEME_STYLE_ID;
    document.head.appendChild(tag);
  }
  tag.textContent = instanceThemeCss(theme);
}
