// @vitest-environment jsdom
import { MockedProvider, type MockedResponse } from "@apollo/client/testing";
import { renderHook, waitFor, act, cleanup } from "@testing-library/react";
import * as React from "react";
import { afterEach, describe, expect, it } from "vitest";

import { measureShare, useOptimizationSavings, useOptimizationSettings } from "./hooks";
import {
  GET_SESSION_OPTIMIZATION_SAVINGS,
  GET_SESSION_OPTIMIZATION_SETTINGS,
  SET_SESSION_OPTIMIZATION_SETTINGS } from "./queries";
import type { OptimizationSavings, OptimizationSettings } from "./types";

const savings = (over: Partial<OptimizationSavings> = {}): OptimizationSavings => ({
  days: 30,
  inputTokens: 900,
  savedTokens: 100,
  savedShare: 0.1,
  utilityCalls: 0,
  energyLowWh: 0,
  energyHighWh: 0,
  energyTableVersion: 1,
  measures: [
    { measure: "search_result_cap", tokens: 60, alwaysOn: false },
    { measure: "dedupe_search_hits", tokens: 1, alwaysOn: false },
    { measure: "slim_search_output", tokens: 39, alwaysOn: true },
  ],
  ...over,
});

describe("measureShare", () => {
  it("is tokens over saved plus input, as a whole percent", () => {
    expect(measureShare(savings(), "search_result_cap")).toBe(6);
    expect(measureShare(savings(), "slim_search_output")).toBe(4);
  });

  it("rounds to the nearest whole number", () => {
    const only = (tokens: number, inputTokens: number) =>
      measureShare(
        savings({ inputTokens, savedTokens: 0, measures: [{ measure: "a", tokens, alwaysOn: false }] }),
        "a",
      );
    expect(only(2, 3)).toBe(67);
    expect(only(1, 300)).toBe(0);
    expect(only(1, 200)).toBe(1);
  });

  it("is null with no traffic", () => {
    expect(measureShare(savings({ inputTokens: 0, savedTokens: 0 }), "search_result_cap")).toBeNull();
  });

  it("is null for a measure that is not in the report", () => {
    expect(measureShare(savings(), "nope")).toBeNull();
  });
});

const settings = (over: Partial<OptimizationSettings> = {}): OptimizationSettings => ({
  licensed: true,
  enabled: false,
  measures: {
    dedupe_search_hits: true,
    search_result_cap_enabled: false,
    search_result_cap_tokens: 20000,
    old_tool_outputs_enabled: true,
    old_tool_outputs_turns: 3,
    utility_model: "",
  },
  capRange: { min: 5000, max: 60000, step: 1000 },
  turnsRange: { min: 1, max: 10, step: 1 },
  ...over,
});

describe("useOptimizationSettings.save", () => {
  afterEach(cleanup);

  it("sends only the changed keys, then refetches", async () => {
    let mutationInput: unknown = null;
    let reads = 0;
    const mocks: MockedResponse[] = [
      {
        request: { query: GET_SESSION_OPTIMIZATION_SETTINGS },
        result: () => {
          reads += 1;
          return { data: { sessionOptimizationSettings: settings({ enabled: reads > 1 }) } };
        },
        maxUsageCount: 5,
      },
      {
        request: {
          query: SET_SESSION_OPTIMIZATION_SETTINGS,
          variables: { input: { enabled: true } },
        },
        result: () => {
          mutationInput = { enabled: true };
          return { data: { setSessionOptimizationSettings: settings({ enabled: true }) } };
        },
      },
    ];
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <MockedProvider mocks={mocks}>{children}</MockedProvider>
    );
    const { result } = renderHook(() => useOptimizationSettings(), { wrapper });
    await waitFor(() => expect(result.current.data?.enabled).toBe(false));

    await act(async () => {
      await result.current.save({ enabled: true });
    });

    expect(mutationInput).toEqual({ enabled: true });
    expect(reads).toBe(2);
    await waitFor(() => expect(result.current.data?.enabled).toBe(true));
  });

  it("drops undefined keys from a nested measures patch", async () => {
    let matched = false;
    const mocks: MockedResponse[] = [
      {
        request: { query: GET_SESSION_OPTIMIZATION_SETTINGS },
        result: { data: { sessionOptimizationSettings: settings() } },
        maxUsageCount: 5,
      },
      {
        request: {
          query: SET_SESSION_OPTIMIZATION_SETTINGS,
          variables: {
            input: {
              measures: {
                search_result_cap_enabled: true,
                search_result_cap_tokens: 30000,
              },
            },
          },
        },
        result: () => {
          matched = true;
          return { data: { setSessionOptimizationSettings: settings() } };
        },
      },
    ];
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <MockedProvider mocks={mocks}>{children}</MockedProvider>
    );
    const { result } = renderHook(() => useOptimizationSettings(), { wrapper });
    await waitFor(() => expect(result.current.data).toBeDefined());
    await act(async () => {
      await result.current.save({
        enabled: undefined,
        measures: {
          dedupe_search_hits: undefined,
          search_result_cap_enabled: true,
          search_result_cap_tokens: 30000,
        },
      });
    });
    expect(matched).toBe(true);
  });

  it("sends the history and utility-model keys, dropping undefined ones", async () => {
    let matched = false;
    const input = {
      measures: {
        old_tool_outputs_enabled: false,
        old_tool_outputs_turns: 5,
        utility_model: "",
      },
    };
    const mocks: MockedResponse[] = [
      {
        request: { query: GET_SESSION_OPTIMIZATION_SETTINGS },
        result: { data: { sessionOptimizationSettings: settings() } },
        maxUsageCount: 5,
      },
      {
        request: { query: SET_SESSION_OPTIMIZATION_SETTINGS, variables: { input } },
        result: () => {
          matched = true;
          return { data: { setSessionOptimizationSettings: settings() } };
        },
      },
    ];
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <MockedProvider mocks={mocks}>{children}</MockedProvider>
    );
    const { result } = renderHook(() => useOptimizationSettings(), { wrapper });
    await waitFor(() => expect(result.current.data).toBeDefined());
    await act(async () => {
      await result.current.save({
        measures: { ...input.measures, dedupe_search_hits: undefined },
      });
    });
    expect(matched).toBe(true);
  });
});

describe("useOptimizationSavings", () => {
  afterEach(cleanup);

  it("passes the three energy fields through", async () => {
    const value = savings({ energyLowWh: 700, energyHighWh: 10000, energyTableVersion: 1 });
    const mocks: MockedResponse[] = [
      {
        request: { query: GET_SESSION_OPTIMIZATION_SAVINGS, variables: { days: 30 } },
        result: { data: { sessionOptimizationSavings: { __typename: "SessionOptimizationSavings", ...value } } },
      },
    ];
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <MockedProvider mocks={mocks}>{children}</MockedProvider>
    );
    const { result } = renderHook(() => useOptimizationSavings({ days: 30 }), { wrapper });
    await waitFor(() => expect(result.current.data).toBeDefined());
    expect(result.current.data?.energyLowWh).toBe(700);
    expect(result.current.data?.energyHighWh).toBe(10000);
    expect(result.current.data?.energyTableVersion).toBe(1);
  });
});
