/**
 * When a stored chat message was sent, for display next to the message.
 *
 * The stored row's `createdAt` travels in the message's metadata
 * (`withStoredTime`); a message that is streaming or was sent in the current
 * page session has none yet and shows no time.
 */

export type MessageTimeLabel = {
  /** For `<time dateTime>`. */
  iso: string;
  /** Hours and minutes for a message from today, date plus time otherwise. */
  label: string;
  /** Full date and time, for the hover title and screen readers. */
  full: string;
};

const sameDay = (a: Date, b: Date): boolean =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

/** Null for a missing or unreadable value: the caller then renders nothing. */
export function messageTimeLabel(
  value: unknown,
  locale: string,
  now: Date = new Date(),
  timeZone?: string,
): MessageTimeLabel | null {
  if (typeof value !== "string" && typeof value !== "number" && !(value instanceof Date)) return null;
  if (value === "") return null;
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const zone = timeZone ? { timeZone } : {};
  const time = new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit", ...zone });
  const dateTime = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short", ...zone });
  const full = new Intl.DateTimeFormat(locale, { dateStyle: "full", timeStyle: "medium", ...zone });
  // "Today" is decided in the zone the label is shown in.
  const inZone = (d: Date) => (timeZone ? new Date(d.toLocaleString("en-US", { timeZone })) : d);
  const today = sameDay(inZone(date), inZone(now));
  return { iso: date.toISOString(), label: today ? time.format(date) : dateTime.format(date), full: full.format(date) };
}

/**
 * A stored message row (`content` = the UI message as JSON, `createdAt` = when
 * the row was written) as a UI message that carries its time in
 * `metadata.createdAt`. A time the message already carries is kept. Null for
 * content that is not JSON.
 */
export function withStoredTime<T extends { metadata?: unknown } = any>(row: {
  content: string;
  createdAt?: string | null;
}): T | null {
  let message: any;
  try {
    message = JSON.parse(row.content);
  } catch {
    return null;
  }
  if (!message || typeof message !== "object" || !row.createdAt) return message ?? null;
  const metadata = message.metadata && typeof message.metadata === "object" ? message.metadata : {};
  return { ...message, metadata: { ...metadata, createdAt: metadata.createdAt ?? row.createdAt } };
}
