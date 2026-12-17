/**
 * The web search tool used to have one key setting, `perplexity_api_key`.
 * It now has a `provider` and a provider-neutral `api_key`. Agents saved
 * before that keep working because the backend still reads the old row;
 * the editor moves it to `api_key` so the key stays visible and editable.
 */

import type { ToolConfigEntry } from "./tool-config-fields";

export const WEB_SEARCH_PROVIDERS = [
  { id: "perplexity", label: "Perplexity" },
  { id: "tavily", label: "Tavily" },
  { id: "brave", label: "Brave Search" },
] as const;

export const DEFAULT_WEB_SEARCH_PROVIDER = "perplexity";

const LEGACY_KEY = "perplexity_api_key";

export const normalizeInternetSearchConfig = (config: ToolConfigEntry[]): ToolConfigEntry[] => {
  const hasApiKey = config.some((c) => c.name === "api_key");
  const next: ToolConfigEntry[] = [];
  for (const entry of config) {
    if (entry.name !== LEGACY_KEY) {
      next.push(entry);
    } else if (!hasApiKey) {
      next.push({ ...entry, name: "api_key" });
    }
  }
  // A missing row is added, and an empty one (a freshly enabled tool) gets the default.
  const providerIndex = next.findIndex((c) => c.name === "provider");
  if (providerIndex === -1) {
    next.push({ name: "provider", type: "string", variable: DEFAULT_WEB_SEARCH_PROVIDER });
  } else if (!next[providerIndex]!.variable) {
    next[providerIndex] = { ...next[providerIndex]!, variable: DEFAULT_WEB_SEARCH_PROVIDER };
  }
  return next;
};
