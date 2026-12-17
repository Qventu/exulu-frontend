/** The web search providers an agent or the Sidekick can use, with the names people see. */
export const WEB_SEARCH_PROVIDERS = [
  { id: "perplexity", label: "Perplexity" },
  { id: "tavily", label: "Tavily" },
  { id: "brave", label: "Brave Search" },
] as const;

export const DEFAULT_WEB_SEARCH_PROVIDER = "perplexity";

/** The display name of a provider id, or null when the id is not one of ours. */
export const webSearchProviderLabel = (id: unknown): string | null =>
  WEB_SEARCH_PROVIDERS.find((p) => p.id === id)?.label ?? null;
