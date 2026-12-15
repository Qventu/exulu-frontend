"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { useContext } from "react";

import { Button } from "@/components/ui/button";
import type { RightsUser } from "@/lib/rights";

import { ConfigContext } from "./config-context";
import { visibleEntries, type NavEntry } from "./nav-config";

/** Reuse the palette's access rules, labels, icons and demo allowlist. */
export function PageToolLinks({
  parent,
  user,
}: {
  parent: NonNullable<NavEntry["parentId"]>;
  user: RightsUser | undefined;
}) {
  const t = useTranslations();
  const config = useContext(ConfigContext);
  if (!user) return null;

  return visibleEntries(user, config ?? {}).map((entry) => {
    if (entry.parentId !== parent || !entry.route) return null;
    const Icon = entry.icon;
    return (
      <Button key={entry.id} asChild variant="outline" size="sm" className="max-md:h-11">
        <Link href={entry.route}>
          <Icon aria-hidden="true" className="mr-2 size-4" />
          {t(entry.i18nKey)}
        </Link>
      </Button>
    );
  });
}
