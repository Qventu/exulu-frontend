import { ChannelApiError, type CustomerLink } from "@/lib/api/whatsapp-channel";

export type LinkView =
  | { kind: "loading" }
  | { kind: "unavailable" } // channel off / not there
  | { kind: "noAccess" } // 403
  | {
      kind: "ready";
      links: CustomerLink[];
      notice?: "rateLimited" | "tryLater" | "failed";
    }
  | {
      kind: "code";
      links: CustomerLink[];
      code: string;
      waUrl: string | null;
      expiresAt: number;
    };

/** ms timestamp at which a code issued at `now` expires. */
export function expiryFrom(now: number, expiresInSeconds: number): number {
  return now + expiresInSeconds * 1000;
}

/** Whole seconds left, never negative. */
export function secondsLeft(expiresAt: number, now: number): number {
  return Math.max(0, Math.floor((expiresAt - now) / 1000));
}

/** "9:05" */
export function formatCountdown(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(total / 60);
  const rest = String(total % 60).padStart(2, "0");
  return `${minutes}:${rest}`;
}

/** The view after an API error from issueCode / customerLinks. */
export function viewForError(error: unknown, links: CustomerLink[]): LinkView {
  if (error instanceof ChannelApiError) {
    if (error.status === 404) return { kind: "unavailable" };
    if (error.status === 403) return { kind: "noAccess" };
    if (error.status === 429) return { kind: "ready", links, notice: "rateLimited" };
    if (error.status === 503) return { kind: "ready", links, notice: "tryLater" };
  }
  return { kind: "ready", links, notice: "failed" };
}

/** "XXXX-XXXX" → "XXXX XXXX" for reading aloud; unknown shapes unchanged. */
export function spacedCode(code: string): string {
  return /^[A-Za-z0-9]{4}-[A-Za-z0-9]{4}$/.test(code) ? code.replace("-", " ") : code;
}
