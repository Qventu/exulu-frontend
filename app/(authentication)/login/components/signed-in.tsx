"use client";

/**
 * /login for a visitor who is already signed in on the companion host and
 * has no destination: "/" is a 404 there, so instead of a redirect a short
 * note and a way to sign out (the signout action is allowed on that host).
 */

import { signOut } from "next-auth/react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";

export function SignedIn() {
  const t = useTranslations("auth.signedIn");
  return (
    <div className="flex flex-col gap-6">
      <p className="text-sm">{t("message")}</p>
      <Button type="button" variant="outline" onClick={() => void signOut({ callbackUrl: "/login" })}>
        {t("signOut")}
      </Button>
    </div>
  );
}
