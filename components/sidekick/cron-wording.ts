/**
 * A cron expression in words, for the Sidekick's schedule card: the routine
 * schedule editor's presets (workflows/cron-presets.ts, matched the same way
 * the editor prefills) mapped to keys in the `sidekick` namespace, so the
 * words are localised. A cron that is no preset has no words; the card shows
 * the cron alone.
 *
 * Lives here, not beside the card: chat/ may not import the workflows
 * feature (eslint feature isolation).
 */

import { matchPreset } from "@/app/(application)/workflows/cron-presets";

const PRESET_KEYS: Record<string, string> = {
  "0 0 * * *": "op.cronPreset.daily",
  "0 * * * *": "op.cronPreset.hourly",
  "0 9 * * 1-5": "op.cronPreset.weekdays",
  "*/15 * * * *": "op.cronPreset.every15",
  "*/30 * * * *": "op.cronPreset.every30",
  "0 0 * * 0": "op.cronPreset.weekly",
  "0 9 1 * *": "op.cronPreset.monthly",
};

/** The `sidekick` message key that says this cron in words, or null. */
export const cronWordsKey = (cron: string): string | null => {
  const preset = matchPreset(cron);
  return preset && Object.hasOwn(PRESET_KEYS, preset.value) ? PRESET_KEYS[preset.value] : null;
};
