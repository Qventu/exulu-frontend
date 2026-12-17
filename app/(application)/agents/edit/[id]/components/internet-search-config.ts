/**
 * The web search tool used to have one key setting, `perplexity_api_key`.
 * It now has a `provider` and a provider-neutral `api_key`. Agents saved
 * before that keep working because the backend still reads the old row;
 * the editor moves it to `api_key` so the key stays visible and editable.
 */

import { DEFAULT_WEB_SEARCH_PROVIDER } from "@/lib/web-search-providers";
import type { AgentTool } from "@/types/models/agent";
import type { ExuluTool } from "@/types/models/tool";

import type { ToolConfigEntry } from "./tool-config-fields";

const LEGACY_KEY = "perplexity_api_key";

export const normalizeInternetSearchConfig = (config: ToolConfigEntry[]): ToolConfigEntry[] => {
  // An empty api_key row counts as absent: it must not hide the old key.
  const hasApiKeyRow = config.some((c) => c.name === "api_key");
  const legacy = config.find((c) => c.name === LEGACY_KEY);
  const next: ToolConfigEntry[] = [];
  for (const entry of config) {
    if (entry.name === LEGACY_KEY) {
      if (!hasApiKeyRow) next.push({ ...entry, name: "api_key" });
    } else if (entry.name === "api_key" && !entry.variable && legacy) {
      next.push({ ...entry, variable: legacy.variable });
    } else {
      next.push(entry);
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

/** The entry the editor stores when a tool is added: empty config rows, web search with its provider seeded. */
export const newToolEntry = (tool: ExuluTool): AgentTool => {
  const config = tool.config?.map((c) => ({ name: c.name, variable: "", type: c.type as ToolConfigEntry["type"] })) ?? [];
  return {
    id: tool.id,
    type: tool.type as AgentTool["type"],
    name: tool.name,
    config: tool.id === "internet_search" ? (normalizeInternetSearchConfig(config) as AgentTool["config"]) : config,
  };
};
