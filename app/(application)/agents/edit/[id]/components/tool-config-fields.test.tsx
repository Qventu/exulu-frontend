// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import * as React from "react";
import { afterEach, describe, expect, test, vi } from "vitest";

import en from "@/messages/en.json";
import type { ExuluTool } from "@/types/models/tool";

import { ToolConfigurationElement, type ToolConfigEntry } from "./tool-config-fields";

afterEach(cleanup);

const tool = {
  id: "internet_search",
  name: "Internet search",
  config: [
    { name: "provider", type: "string", default: "perplexity" },
    { name: "api_key", type: "variable" },
  ],
} as unknown as ExuluTool;

const config: ToolConfigEntry[] = [
  { name: "provider", type: "string", variable: "perplexity" },
  { name: "api_key", type: "variable", variable: "" },
];

const renderFields = (update = vi.fn()) => {
  render(
    <NextIntlClientProvider locale="en" messages={en}>
      <ToolConfigurationElement tool={tool} config={config} variables={[]} update={update} />
    </NextIntlClientProvider>,
  );
  return update;
};

describe("ToolConfigurationElement for internet_search", () => {
  test("labels the provider select and the api key", () => {
    renderFields();
    expect(screen.getByRole("combobox", { name: "Search provider" }).textContent).toContain("Perplexity");
    expect(screen.getByText("API key of the search provider")).toBeTruthy();
  });

  test("choosing Tavily updates the provider row", () => {
    // Radix Select does not open reliably in jsdom (no pointer capture), so open it
    // with the keyboard path it supports and pick the real option.
    const update = renderFields();
    const trigger = screen.getByRole("combobox", { name: "Search provider" });
    trigger.focus();
    fireEvent.keyDown(trigger, { key: "ArrowDown" });
    fireEvent.click(screen.getByRole("option", { name: "Tavily" }));
    expect(update).toHaveBeenCalledWith("tavily", "provider");
  });
});
