// @vitest-environment jsdom
/**
 * The composer's half of the controller seed channel (task 9,
 * artifact-agent-panel plan) — see hooks-seed-input.test.tsx for the
 * controller's own state machine (seedInput/consumePendingInput/nonce) and
 * the doc comment on `ChatSessionController.pendingInput` in hooks.ts for
 * why this channel exists at all, separate from the `?q=` deep link.
 *
 * composer.tsx had no mount harness before this file (composer-send-gate.
 * test.ts asserts against the source instead, for exactly this reason — see
 * its header comment). This one is built narrow and mocked heavily: the
 * controller is a plain object fixture (never the real useChatSession), and
 * `guestMode` is true so the ＋ menu, capability sheet, prompt selector,
 * knowledge modal and save-preset overlay — none of which this file is
 * about — never mount at all. What's left and real: the textarea, the
 * pending-seed effect, and ContextBanner/PinnedContextRow/AutocompleteMenu/
 * HighlightOverlay, all of which render inertly off an empty-knowledge,
 * ok-context, closed-menu controller.
 */
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import * as React from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import de from "@/messages/de.json";
import { ConfigContext, type ConfigContextType } from "@/components/shell/config-context";
import { LanguageProvider } from "@/components/shell/language-provider";
import { UserContext } from "@/app/(application)/authenticated";
import type { Agent } from "@/types/models/agent";
import type { ChatSessionController } from "../hooks";

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/demo/flag", () => ({ isDemoMode: vi.fn(() => false) }));

// Composer (directly) and useComposerAutocomplete (one hop down) both call
// into @apollo/client; neither query/mutation ever needs to resolve for
// this file, so every hook is a stable, inert stub.
vi.mock("@apollo/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@apollo/client")>();
  return {
    ...actual,
    useQuery: vi.fn(() => ({ data: undefined, loading: false })),
    useMutation: vi.fn(() => [vi.fn().mockResolvedValue({}), { loading: false }]),
    useLazyQuery: vi.fn(() => [vi.fn().mockResolvedValue({}), { data: undefined }]),
  };
});

import { Composer } from "./composer";

const AGENT: Agent = {
  id: "agent-1",
  type: "agent",
  name: "Agent",
  slug: "/agents/run",
  model: "gpt-x",
  suggestions_enabled: false,
};

const CONFIG = {
  backend: "http://backend/",
  google_client_id: "",
  auth_mode: "regular",
} as ConfigContextType;

/** A full, real-typed `ChatSessionController` fixture — no `as never`/`as
 *  any`: every field is given a value of its own declared type, so a future
 *  required field left out fails the typecheck instead of being silently
 *  cast away (feedback_typecheck_count_is_equality.md). */
function baseController(overrides: Partial<ChatSessionController> = {}): ChatSessionController {
  return {
    agent: AGENT,
    session: null,
    writeAccess: true,
    creatorEmail: undefined,
    messages: [],
    status: "ready",
    catchingUp: false,
    sendUserMessage: vi.fn().mockResolvedValue(undefined),
    sendQuestionAnswer: vi.fn(),
    stop: vi.fn(),
    regenerate: vi.fn(),
    setMessages: vi.fn(),
    addToolApprovalResponse: vi.fn(),
    ensureSession: vi.fn().mockResolvedValue(null),
    error: null,
    errorRaw: null,
    clearError: vi.fn(),
    tokenCounts: {
      totalTokens: 0,
      reasoningTokens: 0,
      inputTokens: 0,
      outputTokens: 0,
      cachedInputTokens: 0,
    },
    maxInputLength: 4000,
    modelOverride: null,
    setModelOverride: vi.fn(),
    disabledTools: [],
    toggleTool: vi.fn(),
    enableAll: vi.fn(),
    disableAll: vi.fn(),
    preApprovedTools: [],
    approveToolForChat: vi.fn(),
    revokePreApprovedTool: vi.fn(),
    sessionItems: null,
    addSessionItems: vi.fn().mockResolvedValue(undefined),
    removeSessionItem: vi.fn().mockResolvedValue(undefined),
    replaceSessionItems: vi.fn().mockResolvedValue(undefined),
    fileItems: null,
    addFileItem: vi.fn(),
    removeFileItem: vi.fn(),
    suggestions: [],
    filesPanelOpen: false,
    setFilesPanelOpen: vi.fn().mockResolvedValue(undefined),
    sessionFilesCount: null,
    addSessionFiles: vi.fn().mockResolvedValue(undefined),
    pendingInput: null,
    seedInput: vi.fn(),
    consumePendingInput: vi.fn(),
    memoryPanelOpen: false,
    setMemoryPanelOpen: vi.fn(),
    myMemoriesCount: null,
    budgetExceeded: false,
    managedContextEnabled: false,
    contextWindow: null,
    contextOccupancy: 0,
    contextState: "ok",
    compacting: false,
    compactConversation: vi.fn().mockResolvedValue(false),
    claimChecks: {},
    ...overrides,
  };
}

function Wrapper({ children }: { children: React.ReactNode }) {
  return (
    <ConfigContext.Provider value={CONFIG}>
      <UserContext.Provider value={{ user: { id: 1 } }}>
        <LanguageProvider initialLocale="de" initialMessages={de}>
          {children}
        </LanguageProvider>
      </UserContext.Provider>
    </ConfigContext.Provider>
  );
}

const inputAriaLabel = de.chat.composer.inputAriaLabel;

const show = (controller: ChatSessionController) =>
  render(
    <Wrapper>
      <Composer controller={controller} guestMode />
    </Wrapper>,
  );

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  cleanup();
});

describe("Composer — pending seed", () => {
  test("a pending seed lands in the textarea and is consumed", () => {
    const controller = baseController({
      pendingInput: { text: "Summarise this filing", nonce: 1 },
    });

    render(
      <Wrapper>
        <Composer controller={controller} guestMode />
      </Wrapper>,
    );

    const textarea = screen.getByLabelText(inputAriaLabel) as HTMLTextAreaElement;
    expect(textarea.value).toBe("Summarise this filing");
    expect(controller.consumePendingInput).toHaveBeenCalledTimes(1);
  });

  test("a second seed replaces the textarea content", () => {
    const controller = baseController({
      pendingInput: { text: "First prompt", nonce: 1 },
    });
    const { rerender } = render(
      <Wrapper>
        <Composer controller={controller} guestMode />
      </Wrapper>,
    );
    const textarea = screen.getByLabelText(inputAriaLabel) as HTMLTextAreaElement;
    expect(textarea.value).toBe("First prompt");

    // Same component instance, a FRESH controller fixture (distinct mock
    // functions — see the "SAME text" test below for why reusing the first
    // controller's would hide a bug) carrying a new nonce — exactly what a
    // second artifact-panel button click produces on the real controller
    // (seedInput bumps the nonce even for identical text; here the text
    // differs too, which is the easier half to see).
    const second = baseController({
      pendingInput: { text: "Second prompt", nonce: 2 },
    });
    act(() => {
      rerender(
        <Wrapper>
          <Composer controller={second} guestMode />
        </Wrapper>,
      );
    });

    expect(textarea.value).toBe("Second prompt");
    expect(second.consumePendingInput).toHaveBeenCalledTimes(1);
  });

  test("seeding twice with the SAME text still reaches the composer", () => {
    // The nonce, not the text, is what the effect is keyed on — a value
    // comparison on text alone would see "First prompt" === "First prompt"
    // and wrongly skip the second application.
    const controller = baseController({
      pendingInput: { text: "First prompt", nonce: 1 },
    });
    const { rerender } = render(
      <Wrapper>
        <Composer controller={controller} guestMode />
      </Wrapper>,
    );
    const textarea = screen.getByLabelText(inputAriaLabel) as HTMLTextAreaElement;

    // The user clears/edits the field between the two clicks.
    fireEvent.change(textarea, { target: { value: "" } });
    expect(textarea.value).toBe("");

    const second = baseController({
      pendingInput: { text: "First prompt", nonce: 2 },
    });
    act(() => {
      rerender(
        <Wrapper>
          <Composer controller={second} guestMode />
        </Wrapper>,
      );
    });

    expect(textarea.value).toBe("First prompt");
    expect(second.consumePendingInput).toHaveBeenCalledTimes(1);
  });

  test("an app suggestion preserves an unfinished message", () => {
    const controller = baseController();
    const { rerender } = render(<Wrapper><Composer controller={controller} guestMode /></Wrapper>);
    const textarea = screen.getByLabelText(inputAriaLabel) as HTMLTextAreaElement;
    fireEvent.change(textarea, { target: { value: "My draft" } });
    const next = baseController({ pendingInput: { text: "Review this", nonce: 1, append: true } });
    rerender(<Wrapper><Composer controller={next} guestMode /></Wrapper>);
    expect(textarea.value).toBe("My draft\n\nReview this");
    expect(next.sendUserMessage).not.toHaveBeenCalled();
  });

  test("a file reference goes in at the cursor and the caret carries on after it", async () => {
    const controller = baseController();
    const { rerender } = render(<Wrapper><Composer controller={controller} guestMode /></Wrapper>);
    const textarea = screen.getByLabelText(inputAriaLabel) as HTMLTextAreaElement;
    fireEvent.change(textarea, { target: { value: "Compare with last year" } });
    textarea.setSelectionRange(7, 7); // "Compare| with last year"
    const next = baseController({ pendingInput: { text: "@notes.txt", nonce: 1, append: "inline" } });
    rerender(<Wrapper><Composer controller={next} guestMode /></Wrapper>);
    expect(textarea.value).toBe("Compare @notes.txt with last year");
    expect(next.sendUserMessage).not.toHaveBeenCalled();
    // After the existing space that now closes the reference.
    await waitFor(() => expect(textarea.selectionStart).toBe(19));
    expect(document.activeElement).toBe(textarea);
  });

  test("a file reference lands at the end of a draft the cursor was left at the end of", () => {
    const controller = baseController();
    const { rerender } = render(<Wrapper><Composer controller={controller} guestMode /></Wrapper>);
    const textarea = screen.getByLabelText(inputAriaLabel) as HTMLTextAreaElement;
    fireEvent.change(textarea, { target: { value: "Summarise" } });
    const next = baseController({ pendingInput: { text: "@notes.txt", nonce: 1, append: "inline" } });
    rerender(<Wrapper><Composer controller={next} guestMode /></Wrapper>);
    expect(textarea.value).toBe("Summarise @notes.txt ");
  });

  test("a file reference starts an empty draft without a leading space", () => {
    const controller = baseController({ pendingInput: { text: "@notes.txt", nonce: 1, append: "inline" } });
    render(<Wrapper><Composer controller={controller} guestMode /></Wrapper>);
    const textarea = screen.getByLabelText(inputAriaLabel) as HTMLTextAreaElement;
    expect(textarea.value).toBe("@notes.txt ");
  });

  test("a seed never submits — no send mutation fires", () => {
    const controller = baseController({
      pendingInput: { text: "Summarise this filing", nonce: 1 },
    });

    render(
      <Wrapper>
        <Composer controller={controller} guestMode />
      </Wrapper>,
    );

    const textarea = screen.getByLabelText(inputAriaLabel) as HTMLTextAreaElement;
    expect(textarea.value).toBe("Summarise this filing");
    expect(controller.sendUserMessage).not.toHaveBeenCalled();
  });

  test("a null pendingInput leaves a user draft untouched", () => {
    const controller = baseController({ pendingInput: null });
    const { rerender } = render(
      <Wrapper>
        <Composer controller={controller} guestMode />
      </Wrapper>,
    );
    const textarea = screen.getByLabelText(inputAriaLabel) as HTMLTextAreaElement;

    fireEvent.change(textarea, { target: { value: "My own draft" } });
    expect(textarea.value).toBe("My own draft");

    // An unrelated re-render (new controller object, pendingInput still
    // null) must not touch what the user typed.
    const unrelated = baseController({ pendingInput: null });
    act(() => {
      rerender(
        <Wrapper>
          <Composer controller={unrelated} guestMode />
        </Wrapper>,
      );
    });

    expect(textarea.value).toBe("My own draft");
    expect(unrelated.consumePendingInput).not.toHaveBeenCalled();
  });
});

// Lives here because this file owns the only Composer mount harness.
describe("Composer — session files for guests", () => {
  test("guest mode shows no ＋ by default", () => {
    show(baseController());
    expect(screen.queryByTestId("guest-files-trigger")).toBeNull();
  });

  test("with guestFiles the ＋ opens the session files panel and nothing else", () => {
    const controller = baseController();
    render(
      <Wrapper>
        <Composer controller={controller} guestMode guestFiles />
      </Wrapper>,
    );
    const trigger = screen.getByTestId("guest-files-trigger");
    expect(trigger.getAttribute("aria-label")).toBe(de.chat.attach.sessionFiles);
    fireEvent.click(trigger);
    expect(controller.setFilesPanelOpen).toHaveBeenCalledWith(true);
    // The internal ＋ menu (prompts, knowledge, capabilities) stays out.
    expect(screen.queryByLabelText(de.chat.attach.open)).toBeNull();
  });
});

// Lives here because this file owns the only Composer mount harness.
describe("Composer — a required model (the Sidekick without a recommendation)", () => {
  const sendButton = () => screen.getByRole("button", { name: de.chat.composer.send });
  const type = (text: string) =>
    fireEvent.change(screen.getByLabelText(inputAriaLabel), { target: { value: text } });

  test("the send control stays disabled while the model is missing", () => {
    const controller = baseController({ modelMissing: true });
    show(controller);
    type("Build me a support agent");
    expect((sendButton() as HTMLButtonElement).disabled).toBe(true);

    // Enter does not send either.
    fireEvent.keyDown(screen.getByLabelText(inputAriaLabel), { key: "Enter" });
    expect(controller.sendUserMessage).not.toHaveBeenCalled();
  });

  test("once a model is chosen the same text can be sent", () => {
    const missing = baseController({ modelMissing: true });
    const { rerender } = show(missing);
    type("Build me a support agent");
    expect((sendButton() as HTMLButtonElement).disabled).toBe(true);

    const chosen = baseController({ modelMissing: false, modelOverride: "claude-x" });
    rerender(
      <Wrapper>
        <Composer controller={chosen} guestMode />
      </Wrapper>,
    );
    expect((sendButton() as HTMLButtonElement).disabled).toBe(false);
  });
});
