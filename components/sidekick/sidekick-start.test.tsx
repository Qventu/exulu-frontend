// @vitest-environment jsdom
/**
 * The Sidekick's model and language choice (sidekick-start.tsx).
 *
 * What is real: the provider, the shared AgentModelSelector and the Select
 * primitive. What is stubbed: the LiteLLM catalog query, and the controller,
 * which stands in for useChatSession's model override (`modelOverride`,
 * `setModelOverride`, and `modelMissing` derived the way the hook derives it
 * from `modelRequired`, covered in chat/hooks-extra-body.test.tsx). The
 * composer's own gate on `modelMissing` is covered in
 * chat/components/composer-seed.test.tsx.
 */
import { act, cleanup, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import * as React from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { GET_AGENT_LITELLM_CATALOG } from "@/app/(application)/agents/queries";
import type { ChatSessionController } from "@/app/(application)/chat/hooks";
import {
  ConfigContext,
  type ConfigContextType,
} from "@/components/shell/config-context";
import enMessages from "@/messages/en.json";

import { SidekickProvider, useSidekick } from "./sidekick-provider";
import { SidekickStart } from "./sidekick-start";

vi.mock("next/navigation", () => ({
  usePathname: () => "/agents/agent-7",
}));

const catalog = vi.hoisted(() => ({ loaded: true }));
vi.mock("@apollo/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@apollo/client")>();
  const data = {
    litellmCatalog: [
      { model_name: "claude-x", upstream_model: "anthropic/claude-x", tags: [] },
      { model_name: "gemini-y", upstream_model: "vertex/gemini-y", tags: [] },
    ],
  };
  return {
    ...actual,
    useQuery: (query: unknown) =>
      query === GET_AGENT_LITELLM_CATALOG
        ? catalog.loaded
          ? { data, loading: false }
          : { data: undefined, loading: true }
        : { data: undefined, loading: false },
  };
});

const ADMIN = { id: 1, super_admin: true, role: { name: "admin", agents: "write" } };
const MODEL_KEY = "exulu.sidekick.model.1";

const configWith = (recommendedModel: string | null) =>
  ({
    backend: "http://backend",
    sidekick: { enabled: true, recommendedModel, agentId: "sk-agent" },
  }) as unknown as ConfigContextType;

/** The live controller, for assertions and for driving it from outside. */
const live = { current: null as null | ChatSessionController };
const sidekick = { current: null as null | ReturnType<typeof useSidekick> };

/** Holds the override as useChatSession does (null clears it). */
function Host({ modelRequired, messages }: { modelRequired: boolean; messages: number }) {
  const [modelOverride, setOverride] = React.useState<string | null>(null);
  const setModelOverride = React.useCallback(
    (id: string | null) => setOverride(id || null),
    [],
  );
  const controller = {
    messages: Array.from({ length: messages }, (_, i) => ({
      id: `m${i}`,
      role: "user",
      parts: [],
    })),
    modelOverride,
    setModelOverride,
    modelMissing: modelRequired && !modelOverride,
  } as unknown as ChatSessionController;
  const api = useSidekick();
  React.useEffect(() => {
    live.current = controller;
    sidekick.current = api;
  });
  return <SidekickStart controller={controller} />;
}

function show({
  recommendedModel,
  messages = 0,
}: {
  recommendedModel: string | null;
  messages?: number;
}) {
  return render(
    <NextIntlClientProvider locale="en" messages={enMessages}>
      <ConfigContext.Provider value={configWith(recommendedModel)}>
        <SidekickProvider user={ADMIN}>
          <Host modelRequired={!recommendedModel} messages={messages} />
        </SidekickProvider>
      </ConfigContext.Provider>
    </NextIntlClientProvider>,
  );
}

const modelTrigger = () => screen.getByRole("combobox", { name: "Model" });
const languageTrigger = () => screen.getByRole("combobox", { name: "Language" });

beforeEach(() => {
  live.current = null;
  sidekick.current = null;
});

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  catalog.loaded = true;
});

describe("SidekickStart", () => {
  // jsdom has no layout or paint order, so this pins the cause, not the
  // symptom: found in a real browser on 2026-12-17, where neither control
  // could be clicked. With no messages the message column's scroll container
  // overflows its positioned box and paints over anything unpositioned
  // beneath it; the start card must be positioned above it, as the composer is.
  test.each([0, 2])("stays positioned above the message column (%i messages)", (messages) => {
    const { container } = show({ recommendedModel: null, messages });
    const root = container.querySelector('[data-slot="sidekick-start"]')!;
    expect(root.className.split(" ")).toEqual(expect.arrayContaining(["relative", "z-10"]));
  });

  test("with a recommended model, the picker shows it selected and labelled Recommended", () => {
    show({ recommendedModel: "claude-x" });
    expect(screen.getByRole("heading", { name: "Before you start" })).toBeTruthy();
    expect(modelTrigger().textContent).toContain("claude-x");
    expect(modelTrigger().textContent).toContain("Recommended");
    // Nothing to choose before sending: the backend uses the recommendation.
    expect(live.current!.modelOverride).toBeNull();
    expect(live.current!.modelMissing).toBe(false);
    expect(screen.queryByText("Choose a model to start.")).toBeNull();
  });

  test("another choice keeps the recommendation labelled in the list, not on the trigger", () => {
    show({ recommendedModel: "claude-x" });
    act(() => live.current!.setModelOverride("gemini-y"));
    expect(modelTrigger().textContent).toContain("gemini-y");
    expect(modelTrigger().textContent).not.toContain("Recommended");
  });

  test("without a recommended model nothing is preselected and sending waits for a choice", () => {
    show({ recommendedModel: null });
    expect(modelTrigger().textContent).toContain("Select a model");
    expect(modelTrigger().textContent).not.toContain("Recommended");
    expect(live.current!.modelMissing).toBe(true);
    expect(screen.getByText("Choose a model to start.")).toBeTruthy();

    act(() => live.current!.setModelOverride("gemini-y"));
    expect(modelTrigger().textContent).toContain("gemini-y");
    expect(live.current!.modelMissing).toBe(false);
    expect(screen.queryByText("Choose a model to start.")).toBeNull();
  });

  test("the user's last choice is remembered and applied to a fresh conversation", () => {
    const first = show({ recommendedModel: null });
    act(() => live.current!.setModelOverride("gemini-y"));
    expect(window.localStorage.getItem(MODEL_KEY)).toBe("gemini-y");
    first.unmount();

    show({ recommendedModel: null });
    expect(live.current!.modelOverride).toBe("gemini-y");
    expect(live.current!.modelMissing).toBe(false);
    expect(modelTrigger().textContent).toContain("gemini-y");
  });

  test("a remembered model no longer in the list is dropped once the list loads", () => {
    window.localStorage.setItem(MODEL_KEY, "retired-model");
    catalog.loaded = false;
    const view = show({ recommendedModel: "claude-x" });
    // Before the list is there, the remembered choice stands.
    expect(live.current!.modelOverride).toBe("retired-model");

    catalog.loaded = true;
    view.rerender(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <ConfigContext.Provider value={configWith("claude-x")}>
          <SidekickProvider user={ADMIN}>
            <Host modelRequired={false} messages={0} />
          </SidekickProvider>
        </ConfigContext.Provider>
      </NextIntlClientProvider>,
    );
    expect(live.current!.modelOverride).toBeNull();
    expect(window.localStorage.getItem(MODEL_KEY)).toBeNull();
    expect(modelTrigger().textContent).toContain("claude-x");
    expect(modelTrigger().textContent).toContain("Recommended");
  });

  test("a remembered model still in the list is kept once the list loads", () => {
    window.localStorage.setItem(MODEL_KEY, "gemini-y");
    show({ recommendedModel: "claude-x" });
    expect(live.current!.modelOverride).toBe("gemini-y");
    expect(window.localStorage.getItem(MODEL_KEY)).toBe("gemini-y");
  });

  test("a cleared choice is forgotten", () => {
    window.localStorage.setItem(MODEL_KEY, "gemini-y");
    show({ recommendedModel: "claude-x" });
    expect(live.current!.modelOverride).toBe("gemini-y");
    act(() => live.current!.setModelOverride(null));
    expect(window.localStorage.getItem(MODEL_KEY)).toBeNull();
    expect(modelTrigger().textContent).toContain("claude-x");
  });

  test("storage that throws costs only the memory", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    show({ recommendedModel: null });
    act(() => live.current!.setModelOverride("gemini-y"));
    expect(live.current!.modelOverride).toBe("gemini-y");
    vi.restoreAllMocks();
  });

  test("the language defaults to the UI locale and goes through setLanguage", () => {
    show({ recommendedModel: "claude-x" });
    expect(languageTrigger().textContent).toBe("English");
    expect(sidekick.current!.getContext().language).toBe("en");

    act(() => sidekick.current!.setLanguage("de"));
    expect(languageTrigger().textContent).toBe("German");
    expect(sidekick.current!.getContext().language).toBe("de");
  });

  test("after the first message both choices stay, as one compact row", () => {
    show({ recommendedModel: "claude-x", messages: 1 });
    expect(screen.queryByRole("heading", { name: "Before you start" })).toBeNull();
    expect(modelTrigger().textContent).toContain("claude-x");
    expect(languageTrigger().textContent).toBe("English");
  });
});
