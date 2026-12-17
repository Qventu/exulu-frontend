import { describe, expect, test } from "vitest";

import { WEB_SEARCH_PROVIDERS } from "@/lib/web-search-providers";

import { normalizeInternetSearchConfig } from "./internet-search-config";
import type { ToolConfigEntry } from "./tool-config-fields";

describe("normalizeInternetSearchConfig", () => {
  test("renames the old perplexity key row to api_key and keeps its variable", () => {
    const result = normalizeInternetSearchConfig([{ name: "perplexity_api_key", type: "variable", variable: "my_key" }]);
    expect(result.find((c) => c.name === "api_key")).toEqual({ name: "api_key", type: "variable", variable: "my_key" });
    expect(result.some((c) => c.name === "perplexity_api_key")).toBe(false);
    expect(result.find((c) => c.name === "provider")?.variable).toBe("perplexity");
  });

  test("keeps api_key and drops the old row when both exist", () => {
    const result = normalizeInternetSearchConfig([
      { name: "perplexity_api_key", type: "variable", variable: "old" },
      { name: "api_key", type: "variable", variable: "new" },
      { name: "provider", type: "string", variable: "tavily" },
    ]);
    expect(result).toEqual([
      { name: "api_key", type: "variable", variable: "new" },
      { name: "provider", type: "string", variable: "tavily" },
    ]);
  });

  test("adds the provider row to a new entry", () => {
    expect(normalizeInternetSearchConfig([{ name: "api_key", type: "variable", variable: "" }])).toEqual([
      { name: "api_key", type: "variable", variable: "" },
      { name: "provider", type: "string", variable: "perplexity" },
    ]);
  });

  test("fills an empty provider row with perplexity and keeps a chosen one", () => {
    expect(normalizeInternetSearchConfig([{ name: "provider", type: "string", variable: "" }])).toEqual([
      { name: "provider", type: "string", variable: "perplexity" },
    ]);
    expect(normalizeInternetSearchConfig([{ name: "provider", type: "string", variable: "brave" }])[0]?.variable).toBe("brave");
  });

  test("leaves automatic_web_search and search_domain_filter untouched", () => {
    const input: ToolConfigEntry[] = [
      { name: "automatic_web_search", type: "boolean", variable: "true" },
      { name: "search_domain_filter", type: "string", variable: "example.com" },
    ];
    const result = normalizeInternetSearchConfig(input);
    expect(result.filter((c) => c.name !== "provider")).toEqual(input);
  });

  test("is idempotent and does not mutate its input", () => {
    const input: ToolConfigEntry[] = [{ name: "perplexity_api_key", type: "variable", variable: "k" }];
    const once = normalizeInternetSearchConfig(input);
    expect(input).toEqual([{ name: "perplexity_api_key", type: "variable", variable: "k" }]);
    expect(normalizeInternetSearchConfig(once)).toEqual(once);
  });

  test("offers the three providers", () => {
    expect(WEB_SEARCH_PROVIDERS.map((p) => p.id)).toEqual(["perplexity", "tavily", "brave"]);
  });
});
