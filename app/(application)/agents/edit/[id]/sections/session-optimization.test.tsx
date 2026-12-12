/* eslint-disable no-restricted-imports --
   The editor section presents the session-optimization feature's settings and
   reuses its hook and types; the owning feature is the single source of both. */
// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { OptimizationSettings } from "@/app/(application)/session-optimization/types";
import { ConfigContext } from "@/components/shell/config-context";
import en from "@/messages/en.json";

import { SessionOptimizationSection } from "./session-optimization";
import {
  parseAgentOptimization,
  serializeAgentOptimization,
  type AgentOptimizationSetting,
} from "./session-optimization-model";
import type { EditorSectionProps } from "./types";

const hooks = vi.hoisted(() => ({
  settings: undefined as unknown,
}));
vi.mock("@/app/(application)/session-optimization/hooks", () => ({
  useOptimizationSettings: () => ({ data: hooks.settings, loading: !hooks.settings, save: vi.fn() }),
}));

const settings = (over: Partial<OptimizationSettings> = {}): OptimizationSettings => ({
  licensed: true,
  enabled: true,
  measures: {
    dedupe_search_hits: true,
    search_result_cap_enabled: false,
    search_result_cap_tokens: 20000,
  },
  capRange: { min: 5000, max: 60000, step: 1000 },
  ...over,
});

const staged: { current: AgentOptimizationSetting } = { current: null };

function Harness({ initial, entitled = true }: { initial: unknown; entitled?: boolean }) {
  const [value, setValue] = React.useState<AgentOptimizationSetting>(() =>
    parseAgentOptimization(initial),
  );
  React.useEffect(() => {
    staged.current = value;
  });
  const editor = { sessionOptimization: value, setSessionOptimization: setValue };
  return (
    <NextIntlClientProvider locale="en" messages={en}>
      <ConfigContext.Provider
        value={{ entitlements: { "session-optimization": entitled } } as never}
      >
        <SessionOptimizationSection
          {...({ agent: {}, editor, refs: {} } as unknown as EditorSectionProps)}
        />
      </ConfigContext.Provider>
    </NextIntlClientProvider>
  );
}

// Radix measures the slider track; jsdom has no ResizeObserver.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

const radio = (name: RegExp) => screen.getByRole("radio", { name });
const checked = (el: HTMLElement) => el.getAttribute("data-state") === "checked";

beforeEach(() => {
  hooks.settings = settings();
});
afterEach(() => cleanup());

describe("SessionOptimizationSection", () => {
  it("is hidden without the entitlement", () => {
    const { container } = render(<Harness initial={null} entitled={false} />);
    expect(container.innerHTML).toBe("");
  });

  it("shows 'instance' for null and for a malformed stored value", () => {
    for (const raw of [null, "{", { mode: "weird" }, { mode: "own" }]) {
      const { unmount } = render(<Harness initial={raw} />);
      expect(checked(radio(/Use the instance setting/))).toBe(true);
      unmount();
    }
  });

  it("stages each choice and returns to null for the instance", () => {
    render(<Harness initial={null} />);
    fireEvent.click(radio(/Exclude this agent/));
    expect(staged.current).toEqual({ mode: "excluded" });
    fireEvent.click(radio(/Own values/));
    expect(staged.current).toEqual({ mode: "own", measures: {} });
    fireEvent.click(radio(/Use the instance setting/));
    expect(staged.current).toBeNull();
  });

  it("accepts the stored value as a JSON string", () => {
    render(<Harness initial={JSON.stringify({ mode: "excluded" })} />);
    expect(checked(radio(/Exclude this agent/))).toBe(true);
  });

  it("own values: pre-filled from the instance, a change stores only that key", () => {
    hooks.settings = settings({
      measures: {
        dedupe_search_hits: true,
        search_result_cap_enabled: false,
        search_result_cap_tokens: 30000,
      },
    });
    render(<Harness initial={{ mode: "own", measures: {} }} />);
    const dedupe = screen.getByRole("checkbox", { name: /Do not resend hits/ });
    expect(checked(dedupe)).toBe(true);
    expect(screen.getByText("30k tokens")).toBeTruthy();
    fireEvent.click(dedupe);
    expect(staged.current).toEqual({ mode: "own", measures: { dedupe_search_hits: false } });
  });

  it("own values: enabling the cap stores only that key", () => {
    render(<Harness initial={{ mode: "own", measures: {} }} />);
    const cap = screen.getByRole("checkbox", {
      name: "Limit the size per search",
    });
    expect(checked(cap)).toBe(false);
    fireEvent.click(cap);
    expect(staged.current).toEqual({
      mode: "own",
      measures: { search_result_cap_enabled: true },
    });
  });

  it("own values: the agent's own value overrides the instance value", () => {
    render(<Harness initial={{ mode: "own", measures: { dedupe_search_hits: false } }} />);
    expect(checked(screen.getByRole("checkbox", { name: /Do not resend hits/ }))).toBe(false);
  });

  it("does not show the controls for the other choices", () => {
    render(<Harness initial={null} />);
    expect(screen.queryByRole("checkbox")).toBeNull();
  });

  it("shows the choice but no controls while the instance values load", () => {
    hooks.settings = undefined;
    render(<Harness initial={{ mode: "own", measures: {} }} />);
    expect(checked(radio(/Own values/))).toBe(true);
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.queryByTestId("session-optimization-effect")).toBeNull();
  });

  it.each([
    [true, null, /instance switch is on/],
    [false, null, /instance switch is off: this agent is not optimized/],
    [true, { mode: "excluded" }, /never optimized/],
    [false, { mode: "own", measures: {} }, /even while the instance switch is off/],
  ])("effect line (instance enabled=%s, stored=%j)", (enabled, stored, text) => {
    hooks.settings = settings({ enabled });
    render(<Harness initial={stored} />);
    expect(screen.getByTestId("session-optimization-effect").textContent).toMatch(text);
  });
});

describe("agent optimization model", () => {
  it("parses like the backend: drops unknown keys, malformed becomes null", () => {
    expect(
      parseAgentOptimization({ mode: "own", measures: { dedupe_search_hits: false, junk: 1 } }),
    ).toEqual({ mode: "own", measures: { dedupe_search_hits: false } });
    expect(
      parseAgentOptimization({
        mode: "own",
        measures: { search_result_cap_enabled: true },
      }),
    ).toEqual({ mode: "own", measures: { search_result_cap_enabled: true } });
    expect(
      parseAgentOptimization({
        mode: "own",
        measures: { search_result_cap_enabled: "yes" },
      }),
    ).toEqual({ mode: "own", measures: {} });
    expect(parseAgentOptimization([])).toBeNull();
    expect(parseAgentOptimization(3)).toBeNull();
    expect(parseAgentOptimization({ mode: "own", measures: "x" })).toBeNull();
  });

  it("serializes to the stringified value, or null for the instance", () => {
    expect(serializeAgentOptimization(null)).toBeNull();
    expect(serializeAgentOptimization({ mode: "excluded" })).toBe('{"mode":"excluded"}');
    expect(
      serializeAgentOptimization({
        mode: "own",
        measures: {
          search_result_cap_enabled: true,
          search_result_cap_tokens: 9000,
        },
      }),
    ).toBe(
      '{"mode":"own","measures":{"search_result_cap_enabled":true,"search_result_cap_tokens":9000}}',
    );
    expect(
      serializeAgentOptimization({
        mode: "own",
        measures: { search_result_cap_tokens: 9000 },
      }),
    ).toBe('{"mode":"own","measures":{"search_result_cap_tokens":9000}}');
  });
});
