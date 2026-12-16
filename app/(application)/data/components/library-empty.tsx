"use client";

import { isDemoMode } from "@/lib/demo/flag";
import { EMPTY_STATES } from "@/lib/demo/overlays";
import { Database } from "@/components/icons";
import { useTranslations } from "next-intl";
import * as React from "react";

import { EmptyState } from "@/components/primitives/empty-state";

export function LibraryEmpty() {
  const t = useTranslations("knowledge");
  const copy = isDemoMode()
    ? EMPTY_STATES.knowledgeLibrary
    : { title: t("library.empty.title"), description: t("library.empty.description") };
  return <EmptyState icon={Database} title={copy.title} description={copy.description} />;
}
