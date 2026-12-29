"use client";

import { useLocale } from "next-intl";

import { messageTimeLabel } from "@/lib/message-time";
import { cn } from "@/lib/utils";

/**
 * When a stored chat message was sent: hours and minutes for today, date plus
 * time otherwise, the full date and time on hover and for screen readers.
 * Renders nothing for a message without a stored time.
 */
export function MessageTime({ value, className }: { value: unknown; className?: string }) {
  const locale = useLocale();
  const time = messageTimeLabel(value, locale);
  if (!time) return null;
  return (
    <time
      dateTime={time.iso}
      title={time.full}
      aria-label={time.full}
      suppressHydrationWarning
      className={cn("block whitespace-nowrap text-xs text-muted-foreground", className)}
    >
      {time.label}
    </time>
  );
}
