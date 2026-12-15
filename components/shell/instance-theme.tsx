import type { ThemeConfig } from "@/lib/api/config";
import { instanceThemeCss, THEME_STYLE_ID } from "@/lib/instance-theme";

export function InstanceTheme({ theme }: { theme: ThemeConfig }) {
  return <style id={THEME_STYLE_ID}>{instanceThemeCss(theme)}</style>;
}
