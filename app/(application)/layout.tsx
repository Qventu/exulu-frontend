import { microsoftSettings } from "@/lib/auth/oauth-providers";
import "../globals.css";
import "@/app/theme-styles.css";
import { DEMO_BRAND } from "@/lib/demo/brand";
import { DEMO_THEME } from "@/lib/demo/theme";
import { InstanceTheme } from "@/components/shell/instance-theme";
import { themeAttributes } from "@/lib/instance-theme";
import { fontVariables } from "@/lib/fonts";
import type { Viewport } from "next";
import * as React from "react";
import { cn } from "@/lib/utils";
import { cookies } from "next/headers"
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { ThemeProvider } from "@/components/shell/theme-provider";
import Authenticated from "@/app/(application)/authenticated";
import { Toaster as SonnerToaster } from "@/components/ui/sonner";
import { isExternalUser } from "@/lib/rights";
import { publicSurfaceElsewhere, readHostRoutingConfig } from "@/lib/host-routing";
import { serverSideAuthCheck } from "@/lib/server-side-auth-check";
import { ConfigContextProvider } from "@/components/shell/config-context";
import { SidekickProvider } from "@/components/sidekick/sidekick-provider";
import { mediaFeatureConfig } from "@/lib/config/media-features";
import { configApi, BackendConfigType } from "@/lib/api/config";
import { LanguageProvider } from "@/components/shell/language-provider";
import { LOCALE_COOKIE, Locale, defaultLocale } from "@/i18n/config";
import { DEMO_BACKEND_CONFIG } from "@/lib/demo/config";
import { isDemoMode } from "@/lib/demo/flag";
import { getDemoUser } from "@/lib/demo/user";
import { TourOverlay } from "@/components/demo/tour-overlay";
import { DemoBuildGuard } from "@/components/demo/demo-build-guard";
import { DemoUnavailable } from "@/components/demo/demo-unavailable";
import { isDemoSupported } from "@/lib/demo/supported-routes";

// viewport-fit=cover so env(safe-area-inset-*) resolves on notched devices —
// the shell's mobile top bar and drawer pad themselves with it
// (navigation.md §5.6).
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default async function RootLayout({
    children,
}: {
    children: React.ReactNode;
}) {
    const cookieStore = await cookies()
    const sidebarCookie = cookieStore.get("sidebar_state")?.value
    const defaultOpen = sidebarCookie === undefined ? true : sidebarCookie === "true"
    // The demo is German end to end: the tour copy is German, the fixture
    // content is German, and the product ships a full de.json — leaving the
    // shell on the visitor's cookie meant German popovers over English labels.
    const cookieLocale = (cookieStore.get(LOCALE_COOKIE)?.value as Locale) || defaultLocale;
    const locale = isDemoMode() ? ("de" as Locale) : cookieLocale;

    const headersList = await headers()
    const pathname = headersList.get('x-next-pathname') || '/';

    const demoMode = isDemoMode();

    const user = demoMode
      ? getDemoUser()
      : await (async () => {
          const u = await serverSideAuthCheck();
          if (!u) return redirect(`/login${pathname ? `?destination=${pathname}` : ''}`);
          return u;
        })();

    // External users never enter the internal shell — public-agents spec §4.4.
    // Everything they may use lives under /public. This is the ONE gate for the
    // whole route group, so it has to catch every external account, not just
    // the self-registered ones: `users.type` is written only by public
    // sign-up, so a hand-created account on the `external` role used to pass
    // straight through and get the full sidebar. isExternalUser checks the
    // role too, which is the criterion the backend already uses.
    //
    // Where the public surface has its own hostname the account is sent to
    // /login instead, which names the account and offers a sign-out: sessions
    // are per hostname, so after a silent redirect to the customer address
    // this session stayed alive with no way to end it, and a colleague who had
    // tested with a customer account could not get back in.
    if (!demoMode && isExternalUser(user)) {
      return redirect(
        publicSurfaceElsewhere(headersList.get("host"), readHostRoutingConfig())
          ? "/login"
          : "/public/agents",
      );
    }

    // `{}` here is what put "Background workers are not configured" on the
    // tour's evals screen — the banner renders whenever workers.enabled is
    // falsy, and an empty config is falsy. lib/demo/config.ts justifies each
    // value it claims.
    const json: BackendConfigType = demoMode
      ? DEMO_BACKEND_CONFIG
      : await (async () => {
          const backend = await configApi.backend();
          return backend.json() as Promise<BackendConfigType>;
        })();

    // Load messages for the current locale
    const messages = (await import(`../../messages/${locale}.json`)).default;

    const config = {
        feedback: {
            // FEEDBACK_TOKEN is a server-only secret: it stays out of this
            // client-serialized config and is injected by /api/feedback/[kind].
            enabled: process.env.FEEDBACK_ENABLED === "true",
            backend: process.env.FEEDBACK_BACKEND || "",

            featureAgentSlug: process.env.FEATURE_AGENT_SLUG || "",
            featureAgentId: process.env.FEATURE_AGENT_ID || "",

            bugAgentSlug: process.env.BUG_AGENT_SLUG || "",
            bugAgentId: process.env.BUG_AGENT_ID || "",
        },
        backend: process.env.BACKEND || "",
        google_client_id: process.env.GOOGLE_CLIENT_ID || "",
        microsoft_enabled: !!microsoftSettings(process.env),
        auth_mode: process.env.AUTH_MODE || "",
        n8n: {
            enabled: typeof process.env.N8N_URL === "string" && process.env.N8N_URL !== "",
            url: typeof process.env.N8N_URL === "string" ? process.env.N8N_URL : undefined,
        },
        // Shared with the public-agents layout so the two cannot drift again.
        ...mediaFeatureConfig(),
        public_auth: {
            otp_available: !!process.env.EMAIL_SERVER_HOST,
        },
        ...json
    }

    // Themes arrive from the backend as token overrides and are injected below.
    // The demo has no backend to ask, so it substitutes the OPEN token set at
    // this one call site. Deliberately NOT a globals.css edit or a .theme-open
    // class: this is the same path a themed customer deployment already uses
    // via configuration/theme-studio, so the demo shows the product's own
    // tenant theming rather than a coat of paint, and cannot reach anyone else.
    //
    // lib/demo/theme.ts records what is unfinished: Poppins and Playfair are
    // not loaded and fall back, and the light palette's --primary is 2.19:1 as
    // a foreground while being used as one in about 135 places. The demo forces
    // dark below, which is what makes that survivable rather than fixed.
    const themeConfig = demoMode ? DEMO_THEME : await configApi.theme();

    // Same reason as the logo: BACKEND names a host nothing is serving in demo
    // mode, so the tab icon 404s for a lead arriving from a branded PDF.
    const favicon = demoMode
        ? DEMO_BRAND.favicon
        : process.env.BACKEND + "/favicon.png";

    return (
        // Page translation is switched off: a browser translator (Chrome on Android
        // does it unasked when the UI language differs from the phone's) rewrites
        // text nodes behind React's back, and the next streamed update then throws
        // and replaces the whole page with Next's client-side exception screen.
        <html {...themeAttributes(themeConfig)} lang={locale} translate="no" suppressHydrationWarning>
            <head>
                <meta name="google" content="notranslate" />
                <link rel="icon" href={favicon} type="image/png" />
                <link rel="apple-touch-icon" href={favicon} />
                <link rel="manifest" href="/manifest.webmanifest" />
                <InstanceTheme theme={themeConfig} />
            </head>
            <body
                className={cn(
                    `flex flex-col bg-background font-sans antialiased`,
                    fontVariables,
                )}
                // The agent wizard is a Radix dialog portalled to <body>, so it
                // escapes the flex row below and would cover the docked tour
                // panel. data-demo-tour scopes app/globals.css's inset rule to
                // demo mode only; no other deployment has a tour.
                //
                // --tour-panel-w (how much of the right edge the docked panel
                // actually occupies) is deliberately NOT set here as an inline
                // style: it is 0 below md, where the panel docks at the bottom
                // instead of the right (see tour-panel.tsx), and 420px above —
                // a media query in app/globals.css, next to the inset rule
                // that consumes it, rather than a value split across a server
                // render and a stylesheet.
                data-demo-tour={demoMode ? "active" : undefined}
            >
                <ConfigContextProvider config={config}>
                    <LanguageProvider initialLocale={locale} initialMessages={messages}>
                        <ThemeProvider
                            attribute="class"
                            /* Dark by default in the demo, and NOT following
                               the visitor's OS. A lead arrives from a dark
                               OPEN-branded PDF, and the palette was designed
                               dark-first: light mode's --primary is 2.19:1 as
                               a foreground, so a visitor on a light-mode
                               machine would have met the one combination that
                               is close to illegible. Everywhere else keeps
                               system, which is the product's own behaviour. */
                            defaultTheme={demoMode ? "dark" : "system"}
                            enableSystem={!demoMode}
                            forcedTheme={demoMode ? "dark" : undefined}
                            disableTransitionOnChange>
                            {/* Mounted here, above the shell, so the
                                Sidekick's open state and conversation survive
                                navigation. State only; the panel renders in
                                the app shell (authenticated.tsx). */}
                            <SidekickProvider user={user}>
                            <div className="flex min-h-0 grow w-full flex-col md:flex-row">
                                {/* Before <main> in DOM order, last in layout
                                    (tour-panel.tsx's `order-last`): Tab reaches
                                    Zurück and Weiter in three presses instead of
                                    walking the inert sidebar and product first.
                                    Chapters end on product routes in this group,
                                    so the panel has to live here. */}
                                {demoMode && <DemoBuildGuard />}
                                {demoMode && <TourOverlay />}
                                {/* The ONE <main> landmark (a11y fix M11) — every
                                    inner content wrapper below this is a div. */}
                                <main className="grow flex min-w-0 w-full">
                                    <div className="grow flex flex-col min-w-0 w-full">
                                        <Authenticated sidebarDefaultOpen={defaultOpen} user={user} demoMode={demoMode}>
                                            {/* The demo user is a super-admin, so
                                                the sidebar offers every route —
                                                including the ones with no fixtures
                                                behind them, which rendered as empty
                                                shells. Swapped INSIDE Authenticated
                                                so the shell, sidebar and tour
                                                overlay survive and the visitor can
                                                navigate back out.

                                                "/" is on the allowlist and must
                                                stay there: replacing children means
                                                the page never runs, and "/" is the
                                                page that redirects into the tour. */}
                                            {demoMode && !isDemoSupported(pathname) ? (
                                                <DemoUnavailable />
                                            ) : (
                                                children
                                            )}
                                        </Authenticated>
                                    </div>
                                </main>
                            </div>
                            </SidekickProvider>
                            <SonnerToaster />
                        </ThemeProvider>
                    </LanguageProvider>
                </ConfigContextProvider>
            </body>
        </html>
    );
}
