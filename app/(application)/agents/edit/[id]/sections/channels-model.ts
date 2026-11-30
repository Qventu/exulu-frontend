/**
 * Pure logic for the WhatsApp channel section: form defaults, validation
 * (mirrors `parseChannelConfig` / `PHONE_NUMBER_ID_RE` in the backend), the
 * PUT body and the mapping of backend refusals to message keys.
 */

import type {
  CannotEnableReason,
  ChannelConfig,
  ChannelLocale,
  ChannelState,
  ChannelView,
} from "@/lib/api/whatsapp-channel";

export interface ChannelForm {
  phoneNumberId: string;
  displayNumber: string;
  linkTtlDays: string;
  sessionIdleHours: string;
  locale: ChannelLocale;
  /** Empty = leave unchanged. Never filled from the server. */
  accessToken: string;
  appSecret: string;
}

export function formFrom(channel: ChannelView | null): ChannelForm {
  return {
    phoneNumberId: channel?.config.phoneNumberId ?? "",
    displayNumber: channel?.config.displayNumber ?? "",
    linkTtlDays: String(channel?.config.linkTtlDays ?? 7),
    sessionIdleHours: String(channel?.config.sessionIdleHours ?? 8),
    locale: channel?.config.locale ?? "de",
    accessToken: "",
    appSecret: "",
  };
}

/**
 * Stored secrets the server can still read. Stored but undecryptable ones
 * (`needsCredentials`) count as none: both have to be entered again.
 */
export function hasUsableSecrets(channel: ChannelView | null): boolean {
  return !!channel?.hasSecrets && !channel.needsCredentials;
}

const wholeNumberIn =(value: string, min: number, max: number) =>
  /^\d+$/.test(value.trim()) && Number(value) >= min && Number(value) <= max;

/** Field -> message key (under `channels.errors`) for every invalid field. */
export function validate(
  form: ChannelForm,
  channel: ChannelView | null,
): Partial<Record<keyof ChannelForm, string>> {
  const errors: Partial<Record<keyof ChannelForm, string>> = {};
  const id = form.phoneNumberId.trim();
  if (!id) errors.phoneNumberId = "required";
  else if (!/^\d+$/.test(id) || id.length > 32) errors.phoneNumberId = "phoneNumberId";
  const display = form.displayNumber.trim();
  if (!display) errors.displayNumber = "required";
  else if (!/\d/.test(display)) errors.displayNumber = "displayNumber";
  if (!wholeNumberIn(form.linkTtlDays, 1, 365)) errors.linkTtlDays = "linkTtlDays";
  if (!wholeNumberIn(form.sessionIdleHours, 1, 168))
    errors.sessionIdleHours = "sessionIdleHours";
  if (!hasUsableSecrets(channel)) {
    if (!form.accessToken.trim()) errors.accessToken = "required";
    if (!form.appSecret.trim()) errors.appSecret = "required";
  }
  return errors;
}

/**
 * The PUT body for a save. The backend replaces `config` as a whole and a
 * missing `texts` resets the stored reply texts, so the loaded ones go back
 * unchanged.
 */
export function saveBody(
  form: ChannelForm,
  existingTexts: Record<string, string>,
): {
  config: Partial<ChannelConfig>;
  secrets?: { accessToken?: string; appSecret?: string };
} {
  // Trimmed; a secret that is empty after trimming is left out, so it never
  // overwrites a stored one.
  const secrets: { accessToken?: string; appSecret?: string } = {};
  const accessToken = form.accessToken.trim();
  const appSecret = form.appSecret.trim();
  if (accessToken) secrets.accessToken = accessToken;
  if (appSecret) secrets.appSecret = appSecret;
  return {
    config: {
      phoneNumberId: form.phoneNumberId.trim(),
      displayNumber: form.displayNumber.trim(),
      linkTtlDays: Number(form.linkTtlDays),
      sessionIdleHours: Number(form.sessionIdleHours),
      locale: form.locale,
      texts: existingTexts,
    },
    ...(Object.keys(secrets).length > 0 ? { secrets } : {}),
  };
}

const REFUSALS = [
  "not_entitled",
  "guest_access_off",
  "guest_mode_not_regular",
  "needs_credentials",
  "invalid_config",
  "link_url_not_configured",
];

/** Key under `channels.cannotEnable` for a 409 reason; "unknown" otherwise. */
export function enableRefusalKey(reason: string | undefined): string {
  return reason && REFUSALS.includes(reason) ? reason : "unknown";
}

/** Why the section is locked, from the SAVED agent and the entitlements. */
export function lockReason(args: {
  entitled: boolean;
  canEnable: ChannelState["canEnable"] | null;
}): "notEntitled" | CannotEnableReason | null {
  if (!args.entitled) return "notEntitled";
  if (args.canEnable && !args.canEnable.ok) return args.canEnable.reason;
  return null;
}
