// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ConfigContext } from "@/components/shell/config-context";
import en from "@/messages/en.json";

import type { OptimizationSavings, OptimizationSettings } from "../types";
import { OptimizationPage } from "./optimization-page";

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

const hooks = vi.hoisted(() => ({
  settings: { data: undefined as unknown, loading: false, save: vi.fn() },
  savings: undefined as unknown,
}));

vi.mock("../hooks", async (orig) => ({
  ...(await orig<typeof import("../hooks")>()),
  useOptimizationSettings: () => hooks.settings,
  useOptimizationSavings: () => ({ data: hooks.savings, loading: false }),
}));
// The utility-model select reads the model catalogue; no Apollo provider here.
vi.mock("@apollo/client", async (orig) => ({
  ...(await orig<typeof import("@apollo/client")>()),
  useQuery: () => ({
    data: { litellmCatalog: [{ model_name: "gpt-5-mini" }, { model_name: "gemini-flash" }] },
    loading: false,
  }),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const settings = (over: Partial<OptimizationSettings> = {}): OptimizationSettings => ({
  licensed: true,
  enabled: true,
  measures: {
    dedupe_search_hits: true,
    search_result_cap_enabled: true,
    search_result_cap_tokens: 20000,
    old_tool_outputs_enabled: true,
    old_tool_outputs_turns: 3,
    utility_model: "",
  },
  capRange: { min: 5000, max: 50000, step: 5000 },
  turnsRange: { min: 1, max: 10, step: 1 },
  ...over,
});

const savings = (over: Partial<OptimizationSavings> = {}): OptimizationSavings => ({
  days: 30,
  inputTokens: 880,
  savedTokens: 120,
  savedShare: 0.12,
  utilityCalls: 0,
  energyLowWh: 0,
  energyHighWh: 0,
  energyTableVersion: 1,
  measures: [
    { measure: "old_tool_outputs", tokens: 80, alwaysOn: false },
    { measure: "dedupe_search_hits", tokens: 40, alwaysOn: false },
    { measure: "search_result_cap", tokens: 60, alwaysOn: false },
    { measure: "slim_search_output", tokens: 20, alwaysOn: true },
  ],
  ...over,
});

function show(entitled = true) {
  return render(
    <NextIntlClientProvider locale="en" messages={en}>
      <ConfigContext.Provider
        value={{ entitlements: { "session-optimization": entitled } } as never}
      >
        <OptimizationPage />
      </ConfigContext.Provider>
    </NextIntlClientProvider>,
  );
}

describe("OptimizationPage", () => {
  beforeEach(() => {
    hooks.settings = { data: settings(), loading: false, save: vi.fn().mockResolvedValue(undefined) };
    hooks.savings = savings();
  });
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("shows the header figure, per-measure shares and the always-on rows", () => {
    show();
    expect(screen.getByText("Session optimization", { selector: "h1" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Analytics" }).getAttribute("href")).toBe("/analytics");
    expect(screen.getByText("-12 % input tokens").className).toContain("text-success");
    expect(screen.getByText("-4 %")).toBeTruthy();
    expect(screen.getByText("-6 %")).toBeTruthy();
    expect(screen.getByText("-2 %")).toBeTruthy();
    expect(screen.getByText("Slimmer search results")).toBeTruthy();
    expect(screen.getByText("Stable prompt for provider caching")).toBeTruthy();
    expect(screen.queryByText(en.sessionOptimization.licenceNote)).toBeNull();
  });

  it("the switch carries no primary (violet) class", () => {
    show();
    const sw = screen.getByRole("switch");
    expect(sw.className).toContain("data-[state=checked]:bg-foreground");
    expect(sw.className).not.toMatch(/primary/);
  });

  it("a share that rounds to zero reads 0 %, not -0 %", () => {
    hooks.savings = savings({ savedShare: 0.001 });
    show();
    expect(screen.getByText("0 % input tokens")).toBeTruthy();
    expect(screen.queryByText(/-0 %/)).toBeNull();
  });

  it("the switch saves only { enabled }", async () => {
    hooks.settings = { ...hooks.settings, data: settings({ enabled: false }) };
    show();
    expect(screen.getByText(en.sessionOptimization.offHint)).toBeTruthy();
    fireEvent.click(screen.getByRole("switch"));
    await waitFor(() => expect(hooks.settings.save).toHaveBeenCalledWith({ enabled: true }));
  });

  it("a measure change saves only that key", async () => {
    show();
    fireEvent.click(screen.getByRole("checkbox", { name: "Do not resend hits already delivered" }));
    await waitFor(() =>
      expect(hooks.settings.save).toHaveBeenCalledWith({ measures: { dedupe_search_hits: false } }),
    );
  });

  it("the slider saves on release with only the cap", async () => {
    show();
    fireEvent.keyDown(screen.getByRole("slider"), { key: "ArrowRight" });
    await waitFor(() =>
      expect(hooks.settings.save).toHaveBeenCalledWith({
        measures: { search_result_cap_tokens: 25000 },
      }),
    );
  });

  it("the cap checkbox saves only its own key", async () => {
    hooks.settings = {
      ...hooks.settings,
      data: settings({
        measures: {
          dedupe_search_hits: true,
          search_result_cap_enabled: false,
          search_result_cap_tokens: 20000,
          old_tool_outputs_enabled: true,
          old_tool_outputs_turns: 3,
          utility_model: "",
        },
      }),
    };
    show();
    fireEvent.click(screen.getByRole("checkbox", { name: "Limit the size per search" }));
    await waitFor(() =>
      expect(hooks.settings.save).toHaveBeenCalledWith({
        measures: { search_result_cap_enabled: true },
      }),
    );
  });

  it("a failed save shows a toast and the control keeps the stored value", async () => {
    hooks.settings.save = vi.fn().mockRejectedValue(new Error("boom"));
    show();
    fireEvent.keyDown(screen.getByRole("slider"), { key: "ArrowRight" });
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(en.sessionOptimization.saveError));
    await waitFor(() => expect(screen.getByText("20k tokens")).toBeTruthy());
  });

  it("without traffic every figure says no data yet, never 0 %", () => {
    hooks.savings = savings({ inputTokens: 0, savedTokens: 0, savedShare: 0, measures: [] });
    show();
    expect(screen.getAllByText("no data yet").length).toBe(5);
    expect(screen.queryByText(/0 %/)).toBeNull();
  });

  it("unlicensed: note shown, switch and controls disabled, always-on rows still shown", () => {
    hooks.settings = { ...hooks.settings, data: settings({ licensed: false, enabled: false }) };
    show(false);
    expect(screen.getByText(en.sessionOptimization.licenceNote)).toBeTruthy();
    expect(screen.getByRole("switch").hasAttribute("disabled")).toBe(true);
    for (const box of screen.getAllByRole("checkbox")) {
      expect(box.hasAttribute("disabled")).toBe(true);
    }
    expect(screen.getByRole("slider").getAttribute("data-disabled")).not.toBeNull();
    expect(screen.getByText("Slimmer search results")).toBeTruthy();
    expect(screen.getByText("-2 %")).toBeTruthy();
  });

  it("trusts the query over the context for the licence", () => {
    hooks.settings = { ...hooks.settings, data: settings({ licensed: false }) };
    show(true);
    expect(screen.getByRole("switch").hasAttribute("disabled")).toBe(true);
  });

  it("shows a loading state without settings, an error when the load failed", () => {
    hooks.settings = { data: undefined, loading: true, save: vi.fn() };
    const { unmount } = show();
    expect(screen.queryByRole("switch")).toBeNull();
    expect(screen.queryByText(en.sessionOptimization.loadError)).toBeNull();
    unmount();
    hooks.settings = { data: undefined, loading: false, save: vi.fn() };
    show();
    expect(screen.getByText(en.sessionOptimization.loadError)).toBeTruthy();
  });

  it("shows the electricity estimate as a range under the token figure", () => {
    hooks.savings = savings({ energyLowWh: 700, energyHighWh: 10000 });
    show();
    expect(screen.getByText(/0\.7–10 kWh electricity saved \(estimate\)/)).toBeTruthy();
  });

  it("hides the estimate when nothing is recorded or the instance is unlicensed", () => {
    show();
    expect(screen.queryByText(/electricity saved/)).toBeNull();
    cleanup();
    hooks.savings = savings({ energyLowWh: 700, energyHighWh: 10000 });
    hooks.settings = { ...hooks.settings, data: settings({ licensed: false, enabled: false }) };
    show(false);
    expect(screen.queryByText(/electricity saved/)).toBeNull();
  });
});
