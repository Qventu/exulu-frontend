/**
 * Public agents route-group layout — wraps all /public/agents/* routes.
 *
 * - Same head/theme/providers as (authentication) layout: white-label theming
 *   via backend `GET /theme` CSS variables, backend favicons, locale from the
 *   NEXT_LOCALE cookie, ConfigContextProvider + LanguageProvider + ThemeProvider
 *   + Toaster.
 * - NO AuthShell wrapper: individual pages decide their own frame.
 * - Exposes `public_auth.otp_available` in the config context so pages can
 *   gate OTP flows on EMAIL_SERVER_HOST being set.
 */
import "../../globals.css";
import { fontVariables } from "@/lib/fonts";
import type { Viewport } from "next";
import { cookies } from "next/headers";
import * as React from "react";

import { ConfigContextProvider } from "@/components/shell/config-context";
import { LanguageProvider } from "@/components/shell/language-provider";
import { LocaleFromQuery } from "@/components/shell/locale-from-query";
import { ThemeProvider } from "@/components/shell/theme-provider";
import { Toaster } from "@/components/ui/sonner";
import { LOCALE_COOKIE, Locale, defaultLocale } from "@/i18n/config";
import { configApi } from "@/lib/api/config";
import { mediaFeatureConfig } from "@/lib/config/media-features";
import { cn } from "@/lib/utils";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const cookieStore = await cookies();
  const locale = (cookieStore.get(LOCALE_COOKIE)?.value as Locale) || defaultLocale;
  const messages = (await import(`../../../messages/${locale}.json`)).default;

  // Deliberately smaller than the authenticated layout's config: no feedback
  // backend, no Google client id. Feature availability for the composer's
  // microphone and read-aloud comes from the shared helper — building it here
  // by hand is what made the microphone vanish on public pages.
  const config = {
    backend: process.env.BACKEND || "",
    google_client_id: "",
    auth_mode: process.env.AUTH_MODE || "",
    public_auth: {
      otp_available: !!process.env.EMAIL_SERVER_HOST,
    },
    ...mediaFeatureConfig(),
  };

  const themeConfig = await configApi.theme();

  return (
    // Page translation is switched off: a browser translator (Chrome on Android
    // does it unasked when the UI language differs from the phone's) rewrites
    // text nodes behind React's back, and the next streamed update then throws
    // and replaces the whole page with Next's client-side exception screen.
    <html lang={locale} translate="no" suppressHydrationWarning>
      <head>
        <meta name="google" content="notranslate" />
        <link rel="icon" href={process.env.BACKEND + "/favicon.png"} type="image/png" />
        <link rel="apple-touch-icon" href={process.env.BACKEND + "/favicon.png"} />
        <link rel="manifest" href="/manifest.webmanifest" />
        <style
          dangerouslySetInnerHTML={{
            __html: `
        :root {
          ${Object.entries(themeConfig.light || {})
                .map(([k, v]) => `${k}: ${v};`)
                .join("\n")}
        }
        .dark {
          ${Object.entries(themeConfig.dark || {})
                .map(([k, v]) => `${k}: ${v};`)
                .join("\n")}
        }
      `,
          }}
        />
      </head>

      <body
        className={cn(
          "flex min-h-dvh flex-col bg-background font-sans antialiased",
          fontVariables,
        )}
      >
        <ConfigContextProvider config={config}>
          <LanguageProvider initialLocale={locale} initialMessages={messages}>
            {/* ?lang=de|en presets the UI language for a guest, who has no
                account to carry the preference on. Applied once, then removed
                from the URL — see components/shell/locale-from-query.tsx. */}
            <React.Suspense fallback={null}>
              <LocaleFromQuery />
            </React.Suspense>
            <ThemeProvider
              attribute="class"
              defaultTheme="system"
              enableSystem
              disableTransitionOnChange
            >
              {children}
              <Toaster />
            </ThemeProvider>
          </LanguageProvider>
        </ConfigContextProvider>
      </body>
    </html>
  );
}
