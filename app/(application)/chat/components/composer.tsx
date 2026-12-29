"use client";

/**
 * Composer — "The Quiet Column" composer card (chat.md items 36, 60–70, 72–74, 76–78;
 * replaces the chat.tsx composer region, lines 1074–1394 — all w-[850px] widths removed).
 *
 * Exactly four always-visible controls: ＋ (AttachMenu) · autosize textarea ·
 * mic (flag-gated) · send/stop. The send button is THE purple accent of the
 * screen. Everything else is ghost/muted.
 *
 * Above the card: follow-up suggestion chips in a single scrollable row (63).
 * Inside the card, under the textarea: PinnedContextRow (67/68) and the
 * attachment FileItem grid (74). Below the card: managed-context one-time
 * dismissible hint (72), budget-exceeded destructive bar (73, block half),
 * character counter ≥90% (60), and the AI disclaimer (76).
 *
 * Read-only sessions replace the whole region with one muted bar (36 + 78).
 * Esc closes composer overlays in priority order (77); the textarea's own
 * Esc clears the input (60). `?promptId=` deep links autofill once via
 * GET_PROMPT_BY_ID from chat/queries.ts (65).
 *
 * All conversation state lives in the ChatSessionController (single-instance
 * rule); composer-local state is only the input string, the recording state
 * machine, and the overlay open flags.
 */

import * as React from "react";
import {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useQuery, useMutation } from "@apollo/client";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import TextareaAutosize from "react-textarea-autosize";
import { useDemoAutotype } from "@/components/demo/use-autotype";
import { toast } from "sonner";
import { ArrowUp, Info, Lock, Mic, Plus, Square, Wallet, X } from "@/components/icons";

import { UserContext } from "@/app/(application)/authenticated";
import { ConfigContext } from "@/components/shell/config-context";
import { useLanguage } from "@/components/shell/language-provider";
import { Button } from "@/components/ui/button";
import { Loading } from "@/components/primitives/loading";
import { FileItem } from "@/components/primitives/file-picker";
import { ItemsSelectionModal } from "@/components/items-selection-modal";
import { getToken } from "@/lib/api/client";
import { hasFinePointer } from "@/lib/pointer";
import { cn } from "@/lib/utils";
import { turnInFlight } from "@/lib/session-activity";
import { useIncrementPromptUsage } from "@/hooks/use-prompts";
import { PromptLibrary } from "@/types/models/prompt-library";

import { checkPresetWriteAccess } from "@/lib/presets/check-preset-access";
import { sameItemSet } from "@/lib/presets/preset-items";
import type { ContextPreset } from "@/types/models/context-preset";

import { GET_PROMPT_BY_ID, UPDATE_CONTEXT_PRESET, GET_CONTEXT_PRESETS } from "../queries";
import type { ChatSessionController } from "../hooks";
import { CHAT_COLUMN } from "./chat-shell";
import { AttachMenu } from "./attach-menu";
import { ContextBanner } from "./context-banner";
import { CapabilitySheet } from "./capability-sheet";
import { PinnedContextRow } from "./pinned-context-row";
import { PromptSelectorModal } from "./prompt-selector-modal";
import { SavePresetModal } from "./save-preset-modal";
import { AutocompleteMenu } from "./composer-autocomplete/autocomplete-menu";
import { HighlightOverlay } from "./composer-autocomplete/highlight-overlay";
import { useComposerAutocomplete } from "./composer-autocomplete/use-composer-autocomplete";
import { insertReference, parseCompactInput } from "./composer-autocomplete/matching";

export interface ComposerProps {
  controller: ChatSessionController;
  /** Public /public/agents chat (all guest modes — public, password, and
   *  guest-authenticated): hides the ＋ AttachMenu and skips mounting its
   *  overlays (prompts / knowledge / capabilities) — internal-platform
   *  surfaces that are inert or 401 for external users. */
  guestMode?: boolean;
  /**
   * Guest mode only: show a ＋ that opens the session files panel. For
   * signed-in guests of an agent with a file sandbox; the rest of the ＋ menu
   * (prompts, knowledge, capabilities, compact) stays internal.
   */
  guestFiles?: boolean;
  /**
   * With `guestFiles`: the session those files live in, once it exists, so
   * "@" can list and highlight them (the guest controller has no `session`).
   */
  guestFilesSessionId?: string | null;
}

/** localStorage key for the one-time managed-context hint dismissal (item 72).
 *  NEW key, additive — flagged in the builder report (the stable-key contract
 *  lists only the pre-approval + files-panel + history-rail keys). */
const managedHintKey = (agentId: string) =>
  `chat.managedContextHint.dismissed.${agentId}`;

export function Composer({ controller, guestMode = false, guestFiles = false, guestFilesSessionId = null }: ComposerProps) {
  const t = useTranslations("chat");
  const { user } = useContext(UserContext);
  const configContext = useContext(ConfigContext);
  const { locale } = useLanguage();

  const {
    agent,
    status,
    budgetExceeded,
    maxInputLength,
    suggestions,
    writeAccess,
    contextState,
    catchingUp,
  } = controller;
  const contextBlocked = contextState === "blocked";
  // The host requires a model (the Sidekick without a recommended one) and
  // none is chosen yet: the three send gates below all refuse.
  const modelMissing = !!controller.modelMissing;
  // One definition for "a turn is already running", consulted by all three
  // send gates below. `status` alone is not enough: while catching up on a
  // turn running elsewhere it reads "ready".
  const busyWithATurn = turnInFlight({ status, catchingUp });

  // ── Composer-local state ────────────────────────────────────────────────
  const [input, setInput] = useState("");
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);

  // Focus on mount only where a keyboard is already there. This used to be
  // `autoFocus` on the textarea, which on iOS left the field focused WITHOUT a
  // keyboard (only a real gesture opens it) — and the user's first tap then
  // landed on an already-focused field, which iOS answers with the
  // Paste/AutoFill edit menu instead of the keyboard. Reported from an iPhone
  // as "sometimes no keyboard appears"; the second tap always worked.
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!hasFinePointer(window)) return;
    inputRef.current?.focus();
  }, []);

  // Shared helper: compact conversation and show a success toast.
  // Declared before useComposerAutocomplete so its onExecuteCommand closure
  // can reference it without a use-before-declaration error.
  // Returns true when compaction was accepted, false when the controller
  // no-ops (new session / streaming / already compacting). The caller uses
  // the return value to decide whether to restore the cleared input.
  const executeCompactCommand = useCallback(
    async (steer?: string): Promise<boolean> => {
      const cleaned = steer?.trim();
      const ok = await controller.compactConversation(
        cleaned && cleaned.length > 0 ? cleaned : undefined,
      );
      if (ok) toast.success(t("commands.compact.successToast"));
      // On failure controller.compactConversation already calls setError with
      // the right key (context.insufficientError or the raw server message);
      // no extra toast here to avoid double-surfacing.
      return ok;
    },
    [controller, t],
  );

  // Memoized command handler — avoids busting the applySuggestion closure
  // inside useComposerAutocomplete on every render.
  const handleExecuteCommand = useCallback(
    (id: string, args: string) => {
      // Only one command exists today. Branch on id to keep the surface
      // extensible if a second one lands (v1: cmd:compact).
      if (id === "cmd:compact") void executeCompactCommand(args);
    },
    [executeCompactCommand],
  );

  // Inline "/" (tools & skills) and "@" (session files) autocomplete
  // (spec 2026-07-07). Pure logic in composer-autocomplete/matching.ts.
  const autocomplete = useComposerAutocomplete({
    controller,
    input,
    setInput,
    inputRef,
    onExecuteCommand: handleExecuteCommand,
    guestMode,
    guestFiles: useMemo(
      () => (guestMode && guestFiles ? { sessionId: guestFilesSessionId } : undefined),
      [guestMode, guestFiles, guestFilesSessionId],
    ),
  });

  // Overlay flags (Esc priority chain, item 77).
  const [promptSelectorOpen, setPromptSelectorOpen] = useState(false);
  const [contextModalOpen, setContextModalOpen] = useState(false);
  const [capabilitiesOpen, setCapabilitiesOpen] = useState(false);
  const [savePresetOpen, setSavePresetOpen] = useState(false);
  // Active preset (spec §2): ephemeral, composer-local. Set on apply,
  // cleared on deselect/delete; lost on reload or session switch by design.
  const [activePreset, setActivePreset] = useState<ContextPreset | null>(null);
  // Preset being edited via SavePresetModal's edit mode (metadata + sharing).
  const [editingPreset, setEditingPreset] = useState<ContextPreset | null>(null);

  // Composer-local: AttachMenu → ContextBanner (manual mode) handshake.
  // Cleared by ContextBanner on close/success via onCloseManual.
  const [manualCompactOpen, setManualCompactOpen] = useState(false);

  // Speech-to-text state machine (item 62). Feature hidden unless the shared
  // config enables transcription (EXULU_USE_LITELLM + TRANSCRIPTION_MODEL).
  // Needs BOTH the feature and an identity. The request carries a bearer token
  // and a `User` header, so an anonymous visitor cannot use it — getToken()
  // resolves null and `user.id` would throw. Guests on a public agent that
  // requires sign-in DO have both, which is the case this unhides: the public
  // layout never carried `transcription`, so the microphone was missing there
  // even for signed-in visitors.
  const transcriptionEnabled =
    configContext?.transcription?.enabled === true && !!user?.id;
  const [recordingState, setRecordingState] = useState<
    "idle" | "recording" | "transcribing"
  >("idle");
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);

  // Managed-context one-time dismissible hint (item 72). Default-hidden until
  // localStorage is read to avoid a flash for users who already dismissed it.
  const [managedHintDismissed, setManagedHintDismissed] = useState(true);
  useEffect(() => {
    try {
      setManagedHintDismissed(
        window.localStorage.getItem(managedHintKey(agent.id)) === "true",
      );
    } catch {
      setManagedHintDismissed(false);
    }
  }, [agent.id]);
  const dismissManagedHint = () => {
    setManagedHintDismissed(true);
    try {
      window.localStorage.setItem(managedHintKey(agent.id), "true");
    } catch {
      // Private browsing — session-scoped dismissal is fine.
    }
  };

  // ── Prompt insertion (items 65) ─────────────────────────────────────────
  const [incrementPromptUsage] = useIncrementPromptUsage();

  const [updatePresetContents, { loading: updatingPreset }] = useMutation(
    UPDATE_CONTEXT_PRESET,
    {
      // STRING operation name keeps both document copies fresh (contract §0).
      refetchQueries: [GET_CONTEXT_PRESETS, "GetContextPresets"],
    },
  );

  const presetDirty = useMemo(
    () =>
      Boolean(
        activePreset &&
          !sameItemSet(controller.sessionItems || [], activePreset.preset_items),
      ),
    [activePreset, controller.sessionItems],
  );

  const canUpdatePreset = useMemo(
    () => Boolean(activePreset && user && checkPresetWriteAccess(activePreset, user)),
    [activePreset, user],
  );

  const handleUpdatePreset = async () => {
    if (!activePreset) return;
    const items = controller.sessionItems || [];
    try {
      await updatePresetContents({
        variables: { id: activePreset.id, preset_items: items },
      });
      toast.success(t("presets.updatedToastTitle"), {
        description: t("presets.updatedToastDescription", {
          name: activePreset.name,
        }),
      });
      setActivePreset((prev) => (prev ? { ...prev, preset_items: items } : prev));
    } catch (error) {
      // Dirty state stays so the user can retry.
      console.error("Error updating preset contents:", error);
      toast.error(t("presets.errorToastTitle"), {
        description:
          error instanceof Error ? error.message : t("presets.errorToastDescription"),
      });
    }
  };

  const handleDeselectPreset = async () => {
    setActivePreset(null);
    await controller.replaceSessionItems([]);
  };

  const insertPromptIntoChat = useCallback((promptText: string) => {
    setInput((prev) => (prev ? `${prev}\n\n${promptText}` : promptText));
    inputRef.current?.focus();
  }, []);

  const handleSelectPrompt = useCallback(
    (prompt: PromptLibrary, filledContent: string) => {
      insertPromptIntoChat(filledContent);
      incrementPromptUsage({
        variables: {
          id: prompt.id,
          usage_count: (prompt.usage_count || 0) + 1,
        },
      });
    },
    [incrementPromptUsage, insertPromptIntoChat],
  );

  // ?promptId= deep-link autofill, processed exactly once (item 65).
  const searchParams = useSearchParams();
  const initialPromptId = searchParams.get("promptId");
  const [initialPromptProcessed, setInitialPromptProcessed] = useState(false);
  const { data: initialPromptData } = useQuery<{
    prompt_library_itemById: PromptLibrary;
  }>(GET_PROMPT_BY_ID, {
    variables: { id: initialPromptId },
    skip: !initialPromptId,
  });
  useEffect(() => {
    if (initialPromptData?.prompt_library_itemById && !initialPromptProcessed) {
      const prompt = initialPromptData.prompt_library_itemById;
      setInitialPromptProcessed(true);
      handleSelectPrompt(prompt, prompt.content);
    }
  }, [initialPromptData, initialPromptProcessed, handleSelectPrompt]);

  // `?items=` / `?q=` deep link (task-10 brief, Step 8 — the transcripts
  // reading view's "Ask about this transcript" box). Seeded ONCE, on mount,
  // guarded by a ref rather than a "processed" state flag: a state flag still
  // lets a re-render with a stale `q` closure win a race against the user's
  // first keystroke, while a ref read-and-set in the same synchronous effect
  // body cannot. A later render can therefore never re-seed and clobber
  // whatever the user has since typed.
  const initialItems = searchParams.get("items");
  const initialQuestion = searchParams.get("q");
  const deepLinkSeededRef = useRef(false);
  useEffect(() => {
    if (deepLinkSeededRef.current) return;
    deepLinkSeededRef.current = true;
    if (initialQuestion) {
      // Fills the textarea only — must NOT send (the brief is explicit).
      setInput(initialQuestion);
    }
    if (initialItems) {
      // Same session-item path the ItemsSelectionModal's onConfirm uses below
      // (`controller.addSessionItems`), so pinning behaves identically —
      // dedupe + lazy session creation both live there.
      const gids = initialItems
        .split(",")
        .map((gid) => gid.trim())
        .filter(Boolean);
      if (gids.length > 0) void controller.addSessionItems(gids);
    }
  }, [initialItems, initialQuestion, controller]);

  // Controller seed channel (task 9: artifact-panel open-request prefill).
  // NOT the deep-link effect above, and must not be merged with it: that one
  // seeds ONCE per mount (deepLinkSeededRef), which is exactly wrong here —
  // a second artifact-panel button click, while this same composer instance
  // stays mounted, must still land. `controller.pendingInput` carries a
  // nonce that bumps on every `seedInput` call (even with identical text),
  // so this effect is keyed on the NONCE rather than the text — a value
  // comparison would see no change on a repeat click and silently drop it.
  // `consumePendingInput()` is called immediately after applying it, so the
  // controller's slot returns to null and nothing here can re-apply the same
  // seed on a later, unrelated re-render.
  const lastSeedNonceRef = useRef<number | null>(null);
  const { settleCaret } = autocomplete;
  useEffect(() => {
    const pending = controller.pendingInput;
    if (!pending) return;
    if (lastSeedNonceRef.current === pending.nonce) return;
    lastSeedNonceRef.current = pending.nonce;
    // Fill the composer and stop — this must NEVER submit. A compromised or
    // buggy artifact can only get text in front of the user, never send it
    // under the user's identity.
    // An app opened from a conversation may suggest a prompt while the
    // user is drafting. Preserve their words, just like inserting a prompt.
    if (pending.append === "inline") {
      // The "@" reference of a file just dropped or pasted: it goes in at
      // the cursor (the end, when the field was never touched), and the
      // caret carries on after it. Read now, not when the file was handed
      // over: the user may have kept typing during the upload. Dropped
      // rather than truncated when it would not fit.
      const el = inputRef.current;
      const cursor = el?.selectionEnd ?? null;
      let caret: number | null = null;
      setInput((draft) => {
        const next = insertReference(draft, cursor ?? draft.length, pending.text);
        if (next.text.length > controller.maxInputLength) return draft;
        caret = next.caret;
        return next.text;
      });
      requestAnimationFrame(() => {
        if (!el) return;
        el.focus();
        if (caret === null) return;
        settleCaret(el.value, caret);
        el.setSelectionRange(caret, caret);
      });
    } else {
      setInput((draft) => pending.append && draft ? `${draft}\n\n${pending.text}` : pending.text);
    }
    controller.consumePendingInput();
  }, [controller, settleCaret]);

  // ── Esc priority chain for composer overlays (item 77) ─────────────────
  // The context modal is deliberately NOT in this chain: it hosts a nested
  // "New item" Radix dialog, and Radix's own layer handling must close the
  // child first (closing the parent from a document listener would
  // double-close). Radix dismissal still reaches composer state via the
  // controlled onOpenChange. The remaining single-level overlays mirror the
  // legacy chain (chat.tsx:315–332); Esc with no overlay open clears the
  // input via the textarea's own handler (item 60).
  useEffect(() => {
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (capabilitiesOpen) {
        setCapabilitiesOpen(false);
      } else if (savePresetOpen || editingPreset) {
        setSavePresetOpen(false);
        setEditingPreset(null);
      } else if (promptSelectorOpen) {
        setPromptSelectorOpen(false);
      }
    };
    document.addEventListener("keydown", handleEscape);
    return () => document.removeEventListener("keydown", handleEscape);
  }, [capabilitiesOpen, savePresetOpen, editingPreset, promptSelectorOpen]);

  // ── Send / stop (items 60/61) ───────────────────────────────────────────
  const submit = async (e?: React.FormEvent) => {
    e?.preventDefault();

    // Slash-command interception: users can type "/compact [focus...]" and
    // hit Enter without opening the menu. Runs even when contextBlocked,
    // since compaction is the way OUT of the blocked state.
    // Skipped in guest mode — guests have no access to /compact.
    if (!guestMode) {
      const compactParse = parseCompactInput(input);
      if (compactParse.isCompact) {
        const text = input;
        setInput("");
        const ok = await executeCompactCommand(compactParse.steer);
        if (!ok) setInput(text);
        return;
      }
    }

    if (contextBlocked) {
      toast.error(t("context.blockedToastTitle"), {
        description: t("context.blockedToastDescription"),
      });
      return;
    }
    if (budgetExceeded) {
      toast.error(t("composer.budgetReachedToastTitle"), {
        description: t("composer.budgetReachedToastDescription"),
      });
      return;
    }
    if (modelMissing) {
      toast.error(t("composer.modelMissingToastTitle"), {
        description: t("composer.modelMissingToastDescription"),
      });
      return;
    }
    // A second turn on a session that is already answering would interleave
    // with the first. Every send path funnels through here, so this is the
    // guarantee; the Enter key and the button below merely stop offering it.
    if (turnInFlight({ status, catchingUp })) {
      toast.error(t("composer.stillAnsweringToastTitle"), {
        description: t("composer.stillAnsweringToastDescription"),
      });
      return;
    }
    if (!input.trim()) return;

    const text = input;
    // Clear immediately for the instant-send feel; restore on failure so a
    // failed lazy session creation never eats the user's message.
    setInput("");
    try {
      await controller.sendUserMessage(text);
    } catch {
      setInput(text);
    }
  };

  // The guided demo types its scripted question in and sends it, so a visitor
  // watches the real flow — question going in, retrieval running, answer
  // streaming — rather than a conversation that was already over when the page
  // loaded. No-op outside demo mode.
  useDemoAutotype({
    setInput,
    // The scripted text, not whatever is in `input` — see use-autotype.ts.
    sendText: (text) => {
      setInput("");
      return controller.sendUserMessage(text);
    },
    canSend: writeAccess && status !== "submitted" && status !== "streaming",
  });

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    // Open suggestion menu owns arrows/Enter/Tab/Escape (spec 2026-07-07).
    if (autocomplete.onKeyDown(e)) return;
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (!turnInFlight({ status, catchingUp }) && !modelMissing && input?.trim()) {
        void submit();
      }
    }
    if (e.key === "Escape" && input) {
      setInput("");
      e.preventDefault();
    }
  };

  // ── Speech-to-text (item 62; flow moved verbatim from chat.tsx:616–717) ─
  const handleRecordingStop = async () => {
    const mimeType = mediaRecorderRef.current?.mimeType ?? "audio/webm";
    const ext = mimeType.includes("mp4") ? "m4a" : "webm";
    const blob = new Blob(audioChunksRef.current, { type: mimeType });

    // Silently discard empty recordings (clicked stop before audio captured).
    if (blob.size < 1024) {
      setRecordingState("idle");
      mediaRecorderRef.current = null;
      audioChunksRef.current = [];
      return;
    }

    setRecordingState("transcribing");
    const formData = new FormData();
    formData.append("file", blob, `recording.${ext}`);
    // Pass the user's UI locale as a Whisper language hint — without it,
    // auto-detection often flips short non-English clips to English.
    if (locale) formData.append("language", locale);

    try {
      const token = await getToken();
      if (!token) throw new Error("No valid session token available.");
      const res = await fetch(`${configContext?.backend}/transcribe`, {
        method: "POST",
        // `user.id` is guaranteed by transcriptionEnabled above.
        headers: { Authorization: `Bearer ${token}`, User: String(user?.id ?? "") },
        body: formData,
      });
      if (!res.ok) {
        const errBody = await res
          .json()
          .catch(() => ({ detail: t("composer.transcriptionFailedDescription") }));
        throw new Error(
          errBody.detail || t("composer.transcriptionFailedDescription"),
        );
      }
      const { text } = (await res.json()) as { text?: string };
      if (text) {
        setInput((prev) => (prev ? `${prev} ${text}` : text));
        inputRef.current?.focus();
      }
    } catch (err) {
      toast.error(t("composer.transcriptionFailedTitle"), {
        description:
          err instanceof Error
            ? err.message
            : t("composer.transcriptionFailedDescription"),
      });
    } finally {
      setRecordingState("idle");
      mediaRecorderRef.current = null;
      audioChunksRef.current = [];
    }
  };

  const startRecording = async () => {
    // getUserMedia is only available in secure contexts. On http:// (anything
    // other than localhost/127.0.0.1) navigator.mediaDevices is undefined and
    // the browser will not prompt for permission — fail loudly with a clear
    // message instead of a generic "denied".
    if (typeof window !== "undefined" && !window.isSecureContext) {
      toast.error(t("composer.micUnavailableTitle"), {
        description: t("composer.micInsecureContext", {
          origin: window.location.origin,
        }),
      });
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      toast.error(t("composer.micUnavailableTitle"), {
        description: t("composer.micNoGetUserMedia"),
      });
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      audioChunksRef.current = [];
      const mr = new MediaRecorder(stream);
      mr.ondataavailable = (e) => {
        if (e.data.size > 0) audioChunksRef.current.push(e.data);
      };
      mr.onstop = handleRecordingStop;
      mr.start();
      mediaRecorderRef.current = mr;
      setRecordingState("recording");
    } catch (err) {
      const name = (err as { name?: string })?.name ?? "Error";
      const message = err instanceof Error ? err.message : String(err);
      let description = `${name}: ${message}`;
      if (name === "NotAllowedError") {
        description = t("composer.micPermissionDenied");
      } else if (name === "NotFoundError" || name === "OverconstrainedError") {
        description = t("composer.micNotFound");
      } else if (name === "NotReadableError") {
        description = t("composer.micInUse");
      } else if (name === "SecurityError") {
        description = t("composer.micBlocked");
      }
      toast.error(t("composer.micUnavailableTitle"), { description });
    }
  };

  const stopRecording = () => {
    mediaRecorderRef.current?.stop();
    streamRef.current?.getTracks().forEach((track) => track.stop());
  };

  // Clean up any active recorder/stream on unmount so we don't leak the mic.
  useEffect(
    () => () => {
      if (mediaRecorderRef.current?.state === "recording") {
        mediaRecorderRef.current.stop();
      }
      streamRef.current?.getTracks().forEach((track) => track.stop());
    },
    [],
  );

  // ── Read-only sessions: one muted bar replaces the region (items 36+78) ─
  if (!writeAccess) {
    return (
      <div className="pb-[env(safe-area-inset-bottom)]">
        <div className={cn(CHAT_COLUMN, "pb-4")}>
          <div className="flex items-center gap-2 rounded-lg border bg-muted px-4 py-3 text-sm text-muted-foreground">
            <Lock className="size-4 shrink-0" aria-hidden="true" />
            <span>
              {controller.creatorEmail
                ? t("composer.readOnly", { email: controller.creatorEmail })
                : t("composer.readOnlyNoCreator")}
            </span>
          </div>
        </div>
      </div>
    );
  }

  const showCounter = input.length > maxInputLength * 0.9;
  const showSuggestions =
    suggestions.length > 0 && status !== "streaming" && status !== "submitted";

  return (
    <div className="pb-[env(safe-area-inset-bottom)]">
      {/* Suggestion chips — single horizontally scrollable row (item 63) */}
      {showSuggestions && (
        <div
          role="group"
          className={cn(
            CHAT_COLUMN,
            "mb-2 flex gap-2 overflow-x-auto pb-1 scrollbar-subtle",
          )}
          aria-label={t("composer.suggestionsLabel")}
        >
          {suggestions.map((suggestion, i) => (
            <Button
              key={i}
              type="button"
              variant="outline"
              size="sm"
              className="h-9 max-w-[18rem] shrink-0 rounded-full px-3 text-xs md:h-7"
              onClick={() => {
                setInput(suggestion);
                inputRef.current?.focus();
              }}
            >
              <span className="truncate">{suggestion}</span>
            </Button>
          ))}
        </div>
      )}

      <div className={CHAT_COLUMN}>
        {/* Context-window warn/blocked banner (context-window-management §5b) */}
        <ContextBanner
          controller={controller}
          manualOpen={manualCompactOpen}
          onCloseManual={() => setManualCompactOpen(false)}
        />

        {/* Managed-context one-time dismissible hint (item 72) */}
        {controller.managedContextEnabled && !managedHintDismissed && (
          <div className="mb-2 flex items-start gap-2 rounded-md border bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
            <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
            <span className="min-w-0 flex-1">
              <span className="font-medium text-foreground">
                {t("composer.managedContextTitle")}
              </span>{" "}
              — {t("composer.managedContextHint")}
            </span>
            <button
              type="button"
              onClick={dismissManagedHint}
              aria-label={t("composer.dismissHint")}
              className="-my-2 -mr-2 flex size-11 shrink-0 items-center justify-center rounded-md transition-colors duration-150 hover:bg-accent focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring md:-my-1 md:-mr-1 md:size-6"
            >
              <X className="size-3.5" aria-hidden="true" />
            </button>
          </div>
        )}

        {/* The composer card (items 60/61/62/64–70/74) */}
        <form
          onSubmit={submit}
          className="relative rounded-lg border bg-card p-2"
          data-theme-panel=""
          data-demo-id="chat-composer"
        >
          <AutocompleteMenu autocomplete={autocomplete} />
          <div className="flex items-end gap-1.5">
            {guestMode && guestFiles && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-11 shrink-0 md:size-9"
                aria-label={t("attach.sessionFiles")}
                title={t("attach.sessionFiles")}
                data-testid="guest-files-trigger"
                onClick={() => void controller.setFilesPanelOpen(true)}
              >
                <Plus className="size-5" aria-hidden="true" />
              </Button>
            )}
            {!guestMode && (
              <>
                <AttachMenu
                  controller={controller}
                  onOpenPrompts={() => setPromptSelectorOpen(true)}
                  onOpenContext={() => setContextModalOpen(true)}
                  onOpenCapabilities={() => setCapabilitiesOpen(true)}
                  onCompactRequest={() => setManualCompactOpen(true)}
                />
                {/* Skills & tools surface (items 69/70 + 50 revocation). Mounted
                    here so its desktop popover anchors beside the ＋ trigger. */}
                <CapabilitySheet
                  open={capabilitiesOpen}
                  onOpenChange={setCapabilitiesOpen}
                  controller={controller}
                />
              </>
            )}
            <div className="relative min-w-0 flex-1">
              <HighlightOverlay
                ref={overlayRef}
                value={input}
                ranges={autocomplete.tokenRanges}
              />
              <TextareaAutosize
                autoComplete="off"
                minRows={1}
                maxLength={maxInputLength}
                value={input}
                ref={inputRef}
                onKeyDown={handleKeyDown}
                onChange={(e) => setInput(e.target.value)}
                onSelect={autocomplete.onSelect}
                onBlur={autocomplete.onBlur}
                onScroll={(e) => {
                  if (overlayRef.current) {
                    overlayRef.current.scrollTop = e.currentTarget.scrollTop;
                  }
                }}
                name="message"
                disabled={budgetExceeded || contextBlocked}
                placeholder={
                  contextBlocked
                    ? t("context.placeholderBlocked")
                    : budgetExceeded
                      ? t("composer.placeholderBudgetReached")
                      : t("composer.placeholder")
                }
                className="relative max-h-40 w-full resize-none overflow-y-auto [scrollbar-gutter:stable] bg-transparent px-2 py-2.5 text-base placeholder:text-muted-foreground focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50 md:text-sm"
                aria-label={t("composer.inputAriaLabel")}
                aria-describedby={showCounter ? "composer-length-warning" : undefined}
                aria-autocomplete="list"
                aria-expanded={autocomplete.menuOpen}
                aria-controls={autocomplete.menuOpen ? autocomplete.listboxId : undefined}
                aria-activedescendant={autocomplete.activeOptionId ?? undefined}
              />
            </div>
            {transcriptionEnabled && (
              <Button
                className="size-11 shrink-0 md:size-9"
                variant="ghost"
                size="icon"
                type="button"
                disabled={
                  recordingState === "transcribing" ||
                  status === "submitted" ||
                  status === "streaming"
                }
                onClick={
                  recordingState === "recording" ? stopRecording : startRecording
                }
                aria-label={
                  recordingState === "recording"
                    ? t("composer.stopRecording")
                    : recordingState === "transcribing"
                      ? t("composer.transcribing")
                      : t("composer.startRecording")
                }
              >
                {recordingState === "idle" && (
                  <Mic className="size-5 text-muted-foreground" aria-hidden="true" />
                )}
                {recordingState === "recording" && (
                  <Square
                    className="size-5 text-destructive motion-safe:animate-pulse"
                    aria-hidden="true"
                  />
                )}
                {recordingState === "transcribing" && (
                  <Loading className="size-5" />
                )}
              </Button>
            )}
            {/* Send / stop swap — send is THE purple accent (item 61) */}
            {status !== "streaming" ? (
              <Button
                className="size-11 shrink-0 md:size-9"
                size="icon"
                type="submit"
                disabled={
                  busyWithATurn ||
                  !input?.trim() ||
                  recordingState !== "idle" ||
                  budgetExceeded ||
                  contextBlocked ||
                  modelMissing
                }
                aria-label={t("composer.send")}
              >
                <ArrowUp className="size-5" aria-hidden="true" />
              </Button>
            ) : (
              <Button
                className="size-11 shrink-0 md:size-9"
                size="icon"
                type="button"
                onClick={controller.stop}
                aria-label={t("composer.stop")}
              >
                <Square className="size-4" aria-hidden="true" />
              </Button>
            )}
          </div>

          {/* Pinned knowledge scope chips + save-preset affordance (67/68) */}
          <PinnedContextRow
            controller={controller}
            onSavePreset={() => setSavePresetOpen(true)}
            activePreset={activePreset}
            presetDirty={presetDirty}
            canUpdatePreset={canUpdatePreset}
            updatingPreset={updatingPreset}
            onDeselectPreset={() => void handleDeselectPreset()}
            onUpdatePreset={() => void handleUpdatePreset()}
          />

          {/* Next-message attachments with per-file remove (item 74) */}
          {controller.fileItems && controller.fileItems.length > 0 && (
            <div
              role="group"
              className="grid grid-cols-3 gap-3 pt-2 sm:grid-cols-4"
              aria-label={t("composer.attachmentsLabel")}
            >
              {controller.fileItems.map((s3Key) => (
                <FileItem
                  key={s3Key}
                  s3Key={s3Key}
                  disabled={true}
                  active={false}
                  onRemove={() => controller.removeFileItem(s3Key)}
                />
              ))}
            </div>
          )}
        </form>

        {/* Budget-exceeded destructive bar (item 73, block half) */}
        {budgetExceeded && (
          <div
            className="mt-2 flex items-center gap-2 rounded-md border border-destructive/50 bg-destructive/10 px-3 py-2 text-xs text-destructive"
            role="status"
            aria-live="polite"
          >
            <Wallet className="size-3.5 shrink-0" aria-hidden="true" />
            {t("composer.budgetReachedNotice")}
          </div>
        )}

        {/* Character counter from 90%, max-reached warning (item 60) */}
        {showCounter && (
          <div
            id="composer-length-warning"
            className="mt-1 flex justify-end text-xs text-muted-foreground"
            role="status"
            aria-live="polite"
          >
            {t("composer.charCount", {
              count: input.length,
              max: maxInputLength,
            })}
            {input.length >= maxInputLength && (
              <span className="ml-2 text-destructive">
                {t("composer.maxLengthReached")}
              </span>
            )}
          </div>
        )}

        {/* AI disclaimer (item 76) */}
        <p className="py-2 text-center text-xs text-muted-foreground">
          {t("composer.disclaimer")}
        </p>
      </div>

      {/* ── Overlays (composer-local open state, Esc chain above) ──────────
          Not mounted in guestMode: only reachable via the ＋ menu, and the
          prompt selector fires a GraphQL query on mount that guests can't
          authorize. */}
      {!guestMode && (
        <>
      {/* Prompt selector (item 65) */}
      <PromptSelectorModal
        open={promptSelectorOpen}
        onOpenChange={setPromptSelectorOpen}
        onSelectPrompt={handleSelectPrompt}
        agentId={agent.id}
      />

      {/* Knowledge context / items / presets (items 66/72) — controlled mode;
          all session_items writes go through the controller (dedupe +
          ensureSession live there). */}
      <ItemsSelectionModal
        open={contextModalOpen}
        onOpenChange={setContextModalOpen}
        // Item 72, third placement: the managed-context one-liner inside the
        // Context modal (alongside the ＋-menu subtitle and the composer hint).
        note={
          controller.managedContextEnabled
            ? `${t("composer.managedContextTitle")} — ${t("composer.managedContextHint")}`
            : undefined
        }
        onConfirm={async (data) => {
          await controller.addSessionItems(
            data.map((entry) => `${entry.context.id}/${entry.item.id}`),
          );
        }}
        onSelectContext={async (context) => {
          await controller.addSessionItems([context.id]);
        }}
        onApplyPreset={async (items, preset) => {
          // Replace (not merge): the pinned set becomes the preset (spec §2).
          // activePreset keeps the preset's own item list so dropped invalid
          // items surface as "modified" (spec §4).
          await controller.replaceSessionItems(items);
          setActivePreset(preset);
        }}
        onEditPreset={(preset) => {
          // One overlay at a time: close this dialog before opening the
          // edit surface (never modal-on-modal).
          setContextModalOpen(false);
          setEditingPreset(preset);
        }}
        onPresetDeleted={(presetId) => {
          setActivePreset((prev) => (prev && prev.id === presetId ? null : prev));
        }}
      />

      {/* Save context preset (item 68) + edit mode (spec §1). The key forces
          a remount per target: SavePresetModal seeds its fields from
          existingPreset via useState initializers, which only run on mount. */}
      <SavePresetModal
        key={editingPreset?.id ?? "create"}
        isOpen={savePresetOpen || Boolean(editingPreset)}
        onClose={() => {
          setSavePresetOpen(false);
          setEditingPreset(null);
        }}
        currentItems={controller.sessionItems || []}
        existingPreset={editingPreset ?? undefined}
        onSave={(saved) => {
          // Keep the active-preset chip's metadata in sync after an edit.
          setActivePreset((prev) =>
            prev && prev.id === saved.id ? { ...prev, ...saved } : prev,
          );
        }}
      />
        </>
      )}
    </div>
  );
}
