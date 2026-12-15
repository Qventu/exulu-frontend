"use client";

import { MessageCircle } from "@/components/icons";
import { useTranslations } from "next-intl";
import Link from "next/link";
import * as React from "react";

import { EmptyState } from "@/components/primitives/empty-state";
import { RelativeTime } from "@/components/primitives/relative-time";

import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

import { SessionActivityBadge } from "@/components/widgets/session-activity-badge";
import { visibleSessionActivity } from "@/lib/session-activity";

import type { ResumeSession } from "../hooks";

export interface ResumeStripProps {
  sessions: ResumeSession[];
  loading: boolean;
  error: boolean;
}

export function ResumeStrip({ sessions, loading, error }: ResumeStripProps) {
  const t = useTranslations("home");

  if (loading) {
    return (
      <div role="status" className="divide-y">
        {Array.from({ length: 4 }).map((_, index) => (
          <Skeleton
            key={index}
            className={cn("h-12 w-full rounded-lg", index === 3 && "hidden sm:block")}
          />
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <p className="rounded-lg border border-dashed px-4 py-3 text-sm text-muted-foreground">
        {t("resume.error")}
      </p>
    );
  }

  if (sessions.length === 0) {
    // The zero-agents / first-session case on Home (inventory #4 equivalent
    // for elevated users): one quiet line + the path into chat.
    return (
      <EmptyState
        variant="quiet"
        icon={MessageCircle}
        title={t("resume.emptyTitle")}
        description={t("resume.emptyDescription")}
        action={{ label: t("resume.emptyAction"), href: "/chat" }}
      />
    );
  }

  return (
    <div className="divide-y">
      {sessions.slice(0, 4).map((session, index) => {
        const href = session.agentId ? `/chat/${session.agentId}/${session.id}` : "/chat";
        return (
          <Link
            key={session.id}
            href={href}
            className={cn(
              "flex min-h-12 items-center gap-3 px-2 py-2 hover:bg-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              index === 3 && "hidden sm:flex",
            )}
          >
            <MessageCircle aria-hidden className="size-4 shrink-0 text-muted-foreground" />
            <span className="flex min-w-0 flex-1 flex-col gap-0.5 sm:flex-row sm:items-center sm:gap-4">
              <span className="line-clamp-2 flex-1 break-words text-sm font-medium sm:block sm:truncate">
                {session.title || t("resume.untitled")}
              </span>
              {session.agentName && (
                <span className="truncate text-xs text-muted-foreground sm:w-1/4">
                  {session.agentName}
                </span>
              )}
            </span>
            <span className="text-right text-xs text-muted-foreground sm:min-w-24">
              {visibleSessionActivity(session) ? (
                <SessionActivityBadge session={session} />
              ) : (
                <RelativeTime date={session.updatedAt} />
              )}
            </span>
          </Link>
        );
      })}
    </div>
  );
}
