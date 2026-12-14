"use client";

/**
 * /login for an external account on a deployment whose public surface has its
 * own hostname. The internal routes turn such an account away, and sessions
 * are per hostname: without this screen the visitor was redirected to the
 * customer address while the session here stayed alive, with no sign-out in
 * reach. It names the account and offers both ways out.
 */

import { signOut } from "next-auth/react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";

export function ExternalAccount({ email }: { email: string | null }) {
  const t = useTranslations("auth.externalAccount");
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <h1 className="text-xl font-semibold">
          {email ? t("titleWithEmail", { email }) : t("title")}
        </h1>
        <p className="text-sm text-muted-foreground">{t("message")}</p>
      </div>
      <div className="flex flex-col gap-2">
        <Button type="button" onClick={() => void signOut({ callbackUrl: "/login" })}>
          {t("switchAccount")}
        </Button>
        {/* A plain link, not next/link: on the internal hostname the proxy
            answers /public with a redirect to the customer address, another
            origin, which a client-side route transition cannot follow. */}
        <Button asChild variant="outline">
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a href="/public/agents">{t("toPublic")}</a>
        </Button>
      </div>
    </div>
  );
}
