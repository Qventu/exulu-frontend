"use client"

import { contextDisplayName, SEARCHING_LABEL } from "@/lib/demo/overlays";
import { MessageTime } from "@/components/message-time"
import { useLocale, useTranslations } from "next-intl"
import { DynamicToolUIPart, UIMessage } from "ai"
import { isDemoMode } from "@/lib/demo/flag"
import { Message, MessageContent } from '@/components/ai-elements/message'
import { Response } from '@/components/ai-elements/response'
import { Reasoning, ReasoningTrigger, ReasoningContent } from "@/components/ai-elements/reasoning"
import { Source, Sources, SourcesContent, SourcesTrigger } from "@/components/ai-elements/source"
import { RefreshCcw as RefreshCcwIcon, Copy as CopyIcon, ChevronDown, ChevronRight, Search, FileText, Database, ListChecks, LayoutList, Edit as EditIcon, Trash2 as Trash2Icon, Download as DownloadIcon, ThumbsUp, ThumbsDown, Volume2, Pause, Loader2 } from "@/components/icons"
import { cn } from "@/lib/utils"
import Image from "next/image"
import { toast } from "sonner"
import { ToolIcon } from "./ai-elements/tool-icon"
import { ArtifactScreenshot } from "./ai-elements/artifact-screenshot"
import { SIDEKICK_TOOL_NAMES } from "@/lib/sidekick/tool-names"
import { TodoList } from "./ai-elements/todo-list"
import { DocumentReading, isDocumentReadingPart, type DocumentReadingPart } from "./ai-elements/document-reading"
import { FileItem } from "./primitives/file-picker"
import { Card, CardContent } from "@/components/ui/card";
import { useRouter } from "next/navigation"
import { Badge } from "@/components/ui/badge"
import { TrajectoryReuseIndicator } from "./trajectory-reuse-indicator"
import { trajectoryReuseFromMessage } from "@/app/(application)/chat/components/trajectory-ref"
import { groupRememberParts } from "@/app/(application)/chat/components/memory-card-data"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"
import { Fragment, memo, useState, useEffect, useContext, useMemo, useRef } from "react"
import { ConfigContext } from "@/components/shell/config-context"
import { UserContext } from "@/app/(application)/authenticated"
import { getToken } from "@/lib/api/client"
import { preprocessForTTS, chunkForTTS, TTS_MAX_CONCURRENT } from "@/lib/tts-text"
import { MessageActions, MessageAction } from '@/components/ai-elements/message'
import { ChatAddToolApproveResponseFunction } from "ai"
import { Shimmer } from "@/components/ai-elements/shimmer"
import { useReducedMotion } from "motion/react"
import type { CSSProperties } from "react"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea";
import { Check as CheckIcon, X as XIcon } from "@/components/icons"
import { Checkbox } from "@/components/ui/checkbox"
import { Agent } from "@/types/models/agent"
import { ImageGenerationWidget } from "./image-generation/image-generation-widget"

import { buildMessageHtmlDocument, copyMessageFormatted, stripCitations } from "@/lib/export/message-export"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"

import {
  computeContextSearchData,
  computeUntypedToolData,
  getCachedToolData,
  messageItemPropsEqual,
  type ItemWithChunks,
  type ToolDataCache,
  type ToolReasoningStep,
} from "./message-renderer-tool-data"
import { expandUngroupableUnits, groupRenderUnits, traceRenderUnits, type RenderUnit } from "./message-renderer-tool-groups"

// Only the visible answer (text parts) is exported — reasoning/tool parts
// stay out of copies and downloads.
function messageMarkdown(message: UIMessage): string {
  return (message.parts ?? [])
    .filter((part: any) => part?.type === 'text' && typeof part.text === 'string')
    .map((part: any) => part.text)
    .join('\n\n')
}

/**
 * Copy an answer to the clipboard, optionally without its inline source
 * references. Reported by a client who was deleting them by hand before
 * forwarding answers on to their own customers.
 */
function copyMessage(message: UIMessage, options: { withoutSources?: boolean } = {}) {
  const markdown = messageMarkdown(message)
  const text = options.withoutSources ? stripCitations(markdown) : markdown
  return copyMessageFormatted(text)
    .then((flavor) => {
      toast.success(options.withoutSources ? "Copied without sources" : "Copied message", {
        description: flavor === 'rich'
          ? "Formatted copy — paste into email or WhatsApp."
          : "The message was copied as text.",
      })
    })
    .catch(() => {
      toast.error("Copy failed", { description: "Clipboard is not available in this browser." })
    })
}

function downloadMessage(message: UIMessage, format: 'html' | 'md') {
  // Nothing downstream of here renders citation markers, so they would land in
  // the file as raw `{item_name: …}` braces. A download exists to be sent on,
  // which is exactly when they are noise.
  const markdown = stripCitations(messageMarkdown(message))
  const isHtml = format === 'html'
  const content = isHtml ? buildMessageHtmlDocument(markdown) : markdown
  const blob = new Blob([content], { type: isHtml ? 'text/html' : 'text/markdown' })
  const url = URL.createObjectURL(blob)

  const a = document.createElement('a')
  a.href = url
  a.download = `message-${new Date().getTime()}.${format}`
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)

  toast.success("Downloaded message", {
    description: isHtml
      ? "The message was downloaded as a formatted HTML file."
      : "The message was downloaded as a Markdown file.",
  })
}

function camelCaseToLabel(camelCaseString) {
  if (!camelCaseString || typeof camelCaseString !== 'string') {
    return ''; // Return empty string for null, undefined, or non-string inputs
  }

  // 1. Insert a space before all capital letters that are not at the start of the string.
  let spacedString = camelCaseString.replace(/([A-Z])/g, ' $1');

  // 2. Trim any leading/trailing spaces (if they were introduced at the beginning).
  let trimmedString = spacedString.trim();

  // 3. Capitalize the first letter of the resulting string.
  let finalLabel = trimmedString.charAt(0).toUpperCase() + trimmedString.slice(1);

  return finalLabel;
}

interface MessageRendererProps {
  messages: UIMessage[]
  status?: "streaming" | "idle" | "error" | "submitted" | "ready"
  handleFeedback?: (messageId: string, feedback: 'positive' | 'negative') => void
  className?: string
  showActions?: boolean
  showEdit?: boolean
  agent?: Agent
  showRemove?: boolean
  showTokens?: boolean
  addToolApprovalResponse?: ChatAddToolApproveResponseFunction
  onRegenerate?: () => void
  onUpdate?: (messages: UIMessage[]) => void
  UntypedToolPartComponent?: React.ComponentType<{
    agent: Agent
    untypedToolPart: DynamicToolUIPart
    callId: string
    addToContext: (item: any) => void
    addToolApprovalResponse: ChatAddToolApproveResponseFunction
  }>
  /**
   * Renders a run of identical consecutive tool calls as ONE card — the
   * parallel fan-out case (20 × jira_get_issue in a single step). Optional:
   * without it every part renders individually, exactly as before.
   * See message-renderer-tool-groups.ts for the grouping rule.
   */
  GroupedToolPartComponent?: React.ComponentType<{
    agent: Agent
    toolType: string
    parts: DynamicToolUIPart[]
    addToContext: (item: any) => void
    addToolApprovalResponse: ChatAddToolApproveResponseFunction
  }>
  /**
   * Renders a run of ≥2 consecutive tool calls of ANY kind — across step
   * boundaries, the sequential agent loop — as ONE card. Optional: without
   * it, runs render as before (singles + same-type groups). Pending
   * approvals and bespoke-output tools never enter a trace
   * (message-renderer-tool-groups.ts traceRenderUnits).
   */
  ToolTraceComponent?: React.ComponentType<{
    parts: DynamicToolUIPart[]
  }>
  // Consecutive pending memory_remember approvals render under one "Save
  // all" bar (spec §4.1, groupRememberParts). Optional — when absent, parts
  // render singly via UntypedToolPartComponent as before (no behavior
  // change for other consumers).
  MemoryStackComponent?: React.ComponentType<{
    parts: DynamicToolUIPart[]
    agent: Agent
    addToolApprovalResponse: ChatAddToolApproveResponseFunction
  }>
  // "Recalled N memories" block under an assistant answer (spec §2.5, §4.2).
  // Optional — when absent, nothing renders (no behavior change for other
  // consumers). Reads message.metadata.recalledMemories itself.
  RecalledMemoriesComponent?: React.ComponentType<{
    message: UIMessage
    agent: Agent
  }>
  // Claim-check panel under an assistant answer (spec §5, §5.1), rendered
  // directly after the recalled-memories block so the two sit together.
  // Optional — when absent, nothing renders (no behavior change for other
  // consumers). The factory in message-column.tsx closes over the
  // per-message claimChecks state, same shape as RecalledMemoriesComponent.
  ClaimCheckComponent?: React.ComponentType<{
    message: UIMessage
    agent: Agent
  }>
  addToContext?: (item: any) => void
  writeAccess?: boolean
  AgentVisualComponent?: React.ComponentType<any>
  onQuestionAnswer?: (questionId: string, answerId: string, answerText: string) => void
  // The image_generation widget needs to inject a system message into the
  // live chat after the user selects images, so the assistant sees it on
  // its next turn without requiring a refetch. Optional — passed by chat
  // pages that own a useChat() instance.
  setMessages?: (updater: (prev: UIMessage[]) => UIMessage[]) => void
  config?: {
    marginTopFirstMessage?: string
    customAssistantClassnames?: string
  }
}

type TTSState = "idle" | "loading" | "playing" | "paused"

export function MessageRenderer({
  messages,
  status = "idle",
  agent,
  className,
  showActions = true,
  showTokens = true,
  showEdit = false,
  showRemove = false,
  onRegenerate,
  onUpdate,
  UntypedToolPartComponent,
  GroupedToolPartComponent,
  ToolTraceComponent,
  MemoryStackComponent,
  RecalledMemoriesComponent,
  ClaimCheckComponent,
  addToContext,
  writeAccess = true,
  AgentVisualComponent,
  onQuestionAnswer,
  config,
  addToolApprovalResponse,
  setMessages,
  handleFeedback
}: MessageRendererProps) {
  const t = useTranslations("chat")
  const [editingMessageId, setEditingMessageId] = useState<string | null>(null)
  const [editedText, setEditedText] = useState<string>("")

  // Latest-value refs. The handlers below are invoked from memoized
  // MessageItems whose closures can be several renders old (the memo
  // comparator deliberately ignores handler identity), so every mutable
  // value a handler needs is read through a ref at call time instead of
  // being captured.
  const messagesRef = useRef(messages)
  useEffect(() => { messagesRef.current = messages }, [messages])
  const editedTextRef = useRef(editedText)
  useEffect(() => { editedTextRef.current = editedText }, [editedText])
  const onUpdateRef = useRef(onUpdate)
  useEffect(() => { onUpdateRef.current = onUpdate }, [onUpdate])

  // Text-to-speech. Sentence-chunked streaming playback: text is split into
  // ~300-char chunks, up to TTS_MAX_CONCURRENT chunks are fetched in parallel,
  // and a single shared HTMLAudioElement plays them sequentially as they
  // arrive. Pause/resume is delegated to the audio element; switching to a
  // different message aborts the current playback. Per-message cache stores
  // each chunk's Blob so replays skip the network entirely.
  //
  // Design doc: docs/superpowers/specs/2026-05-25-text-to-speech-design.md
  const configContext = useContext(ConfigContext)
  const userContext = useContext(UserContext)
  const ttsEnabled = configContext?.tts?.enabled === true
  const [ttsStateByMessage, setTtsStateByMessage] = useState<Record<string, TTSState>>({})
  const ttsStateByMessageRef = useRef<Record<string, TTSState>>(ttsStateByMessage)
  useEffect(() => { ttsStateByMessageRef.current = ttsStateByMessage }, [ttsStateByMessage])
  // Per-message cache: sparse array of Blobs indexed by chunk number. Filled
  // as fetches resolve; persists across pauses and replays.
  const ttsCacheRef = useRef<Map<string, Array<Blob | undefined>>>(new Map())
  const audioElRef = useRef<HTMLAudioElement | null>(null)
  const playingMessageIdRef = useRef<string | null>(null)
  // AbortController for the in-flight playback session. Aborted when the user
  // switches messages or unmounts. Cancels both pending fetches and the player
  // loop's wait for the next chunk.
  const playbackAbortRef = useRef<AbortController | null>(null)

  const fetchChunkBlob = async (chunkText: string, signal: AbortSignal): Promise<Blob> => {
    const token = await getToken()
    if (!token) throw new Error("No valid session token available.")
    const res = await fetch(`${configContext?.backend}/speech`, {
      method: "POST",
      signal,
      headers: {
        Authorization: `Bearer ${token}`,
        User: userContext?.user?.id ?? "",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ text: chunkText }),
    })
    if (!res.ok) {
      const errBody = await res.json().catch(() => ({ detail: "Speech generation failed." }))
      throw new Error(errBody.detail || "Speech generation failed.")
    }
    return res.blob()
  }

  // Plays one chunk on the shared audio element and resolves when the chunk
  // ends. Pause/resume on the audio element is transparent — pausing keeps
  // this awaiting `ended`; resuming continues from the same position.
  const playOneChunk = (audio: HTMLAudioElement, blob: Blob, signal: AbortSignal): Promise<void> =>
    new Promise((resolve, reject) => {
      const onEnded = () => { cleanup(); resolve() }
      const onError = () => {
        const e = audio.error
        const codeNames: Record<number, string> = {
          1: "ABORTED",
          2: "NETWORK",
          3: "DECODE",
          4: "SRC_NOT_SUPPORTED",
        }
        const detail = e
          ? `${codeNames[e.code] ?? `code ${e.code}`}${e.message ? `: ${e.message}` : ""}`
          : "unknown"
        console.error("[TTS] audio.error", { code: e?.code, message: e?.message, blobType: blob.type, blobSize: blob.size })
        cleanup()
        reject(new Error(`Audio playback error (${detail})`))
      }
      const onAbort = () => { cleanup(); try { audio.pause() } catch { /* ignore */ }; reject(new Error("aborted")) }
      const cleanup = () => {
        audio.removeEventListener("ended", onEnded)
        audio.removeEventListener("error", onError)
        signal.removeEventListener("abort", onAbort)
      }
      audio.addEventListener("ended", onEnded, { once: true })
      audio.addEventListener("error", onError, { once: true })
      signal.addEventListener("abort", onAbort, { once: true })
      if (audio.src.startsWith("blob:")) URL.revokeObjectURL(audio.src)
      audio.src = URL.createObjectURL(blob)
      audio.play().catch((err) => {
        // play() rejection (AbortError, NotAllowedError, NotSupportedError).
        // The error event handler above may also fire — first-to-reject wins.
        reject(err instanceof Error ? err : new Error(String(err)))
      })
    })

  const handleTtsClick = async (message: UIMessage) => {
    // Lazy-init the shared audio element.
    if (!audioElRef.current) {
      audioElRef.current = new Audio()
    }
    const audio = audioElRef.current
    const currentState = ttsStateByMessageRef.current[message.id] ?? "idle"

    // Pause/resume on the currently playing message.
    if (currentState === "playing") {
      audio.pause()
      setTtsStateByMessage((s) => ({ ...s, [message.id]: "paused" }))
      return
    }
    if (currentState === "paused" && playingMessageIdRef.current === message.id) {
      try {
        await audio.play()
        setTtsStateByMessage((s) => ({ ...s, [message.id]: "playing" }))
      } catch (err) {
        console.error("[TTS] resume failed", err)
      }
      return
    }

    // Fresh play. Abort any existing playback session (cancels in-flight
    // fetches and the player loop) and reset prior message's state.
    if (playbackAbortRef.current) {
      playbackAbortRef.current.abort()
      playbackAbortRef.current = null
    }
    if (playingMessageIdRef.current && playingMessageIdRef.current !== message.id) {
      const prevId = playingMessageIdRef.current
      setTtsStateByMessage((s) => ({ ...s, [prevId]: "idle" }))
    }
    try { audio.pause() } catch { /* ignore */ }

    // Preprocess + chunk.
    const raw = message.parts?.map((p: any) => p?.text ?? "").join("\n") ?? ""
    const { text, truncated } = preprocessForTTS(raw)
    if (!text) {
      toast.error("Nothing to read", { description: "Message has no readable text." })
      return
    }
    if (truncated) {
      toast("Long message truncated", { description: "Only the first 4000 characters will be read." })
    }
    const chunks = chunkForTTS(text)
    const cached = ttsCacheRef.current.get(message.id) ?? new Array<Blob | undefined>(chunks.length)
    // Resize cache if chunk count changed (shouldn't happen — text is stable —
    // but defensive in case the message edited).
    if (cached.length !== chunks.length) {
      cached.length = chunks.length
    }
    ttsCacheRef.current.set(message.id, cached)

    const abortController = new AbortController()
    playbackAbortRef.current = abortController
    playingMessageIdRef.current = message.id
    setTtsStateByMessage((s) => ({ ...s, [message.id]: "loading" }))

    // Per-chunk deferred promises. Player awaits slots[i]; fetcher resolves
    // them in completion order (which may differ from chunk order). When the
    // consumer errors out and aborts the controller, in-flight producer tasks
    // will reject the remaining slots with AbortError — slots after the
    // consumer's exit point have no awaiter, so we attach a no-op `.catch` to
    // suppress unhandled-rejection warnings without losing real errors (the
    // consumer still gets the rejection if it does await the slot).
    const slots: Array<{
      promise: Promise<Blob>
      resolve: (b: Blob) => void
      reject: (e: Error) => void
    }> = chunks.map(() => {
      let resolve!: (b: Blob) => void
      let reject!: (e: Error) => void
      const promise = new Promise<Blob>((res, rej) => { resolve = res; reject = rej })
      promise.catch(() => { /* suppress unhandled rejection for un-awaited slots */ })
      return { promise, resolve, reject }
    })

    // Pre-resolve slots for any already-cached chunks.
    cached.forEach((blob, i) => {
      if (blob) slots[i].resolve(blob)
    })

    // Producer: bounded-concurrency fetcher.
    const producer = (async () => {
      const inflight = new Set<Promise<void>>()
      for (let i = 0; i < chunks.length; i++) {
        if (abortController.signal.aborted) break
        if (cached[i]) continue
        while (inflight.size >= TTS_MAX_CONCURRENT) {
          await Promise.race(inflight)
          if (abortController.signal.aborted) return
        }
        const idx = i
        const task = fetchChunkBlob(chunks[idx], abortController.signal)
          .then((blob) => {
            cached[idx] = blob
            slots[idx].resolve(blob)
          })
          .catch((err) => {
            slots[idx].reject(err instanceof Error ? err : new Error(String(err)))
          })
          .finally(() => { inflight.delete(task) })
        inflight.add(task)
      }
      await Promise.allSettled(inflight)
    })()

    // Consumer: sequential playback loop.
    const consumer = (async () => {
      for (let i = 0; i < chunks.length; i++) {
        if (abortController.signal.aborted) return
        let blob: Blob
        try {
          blob = await slots[i].promise
        } catch (err) {
          if (abortController.signal.aborted) return
          throw err
        }
        if (abortController.signal.aborted) return
        if (i === 0) {
          setTtsStateByMessage((s) => ({ ...s, [message.id]: "playing" }))
        }
        try {
          await playOneChunk(audio, blob, abortController.signal)
        } catch (err) {
          if (abortController.signal.aborted) return
          throw err
        }
      }
    })()

    consumer
      .then(() => {
        if (!abortController.signal.aborted) {
          setTtsStateByMessage((s) => ({ ...s, [message.id]: "idle" }))
          playingMessageIdRef.current = null
        }
      })
      .catch((err) => {
        console.error("[TTS] playback failed", err)
        toast.error("Couldn't play message", { description: err instanceof Error ? err.message : "Audio playback failed." })
        setTtsStateByMessage((s) => ({ ...s, [message.id]: "idle" }))
        playingMessageIdRef.current = null
        abortController.abort()
      })
      .finally(() => {
        // Leave the producer to wind down on its own (its tasks check the
        // signal). No need to await it here.
        void producer
      })
  }

  // Cleanup on unmount: abort any active playback, pause audio, revoke blob URL.
  useEffect(() => () => {
    playbackAbortRef.current?.abort()
    audioElRef.current?.pause()
    if (audioElRef.current?.src.startsWith("blob:")) {
      URL.revokeObjectURL(audioElRef.current.src)
    }
    audioElRef.current = null
    ttsCacheRef.current.clear()
  }, [])

  const handleStartEdit = (messageId: string, currentText: string) => {
    setEditingMessageId(messageId)
    setEditedText(currentText)
  }

  const handleRemove = (messageId: string) => {
    const onUpdateFn = onUpdateRef.current
    if (!onUpdateFn) return
    const currentMessages = messagesRef.current
    const index = currentMessages.findIndex(msg => msg.id === messageId)
    const nextMessage = currentMessages[index + 1]
    let updatedMessages = currentMessages.filter(msg => msg.id !== messageId)

    // If the next message is a placeholder message, remove it
    if ((nextMessage?.metadata as any)?.type === 'placeholder') {
      updatedMessages = updatedMessages.filter(msg => msg.id !== nextMessage.id)
    }
    onUpdateFn(updatedMessages)
  }

  const handleCancelEdit = () => {
    setEditingMessageId(null)
    setEditedText("")
  }

  const handleConfirmEdit = (messageId: string) => {
    const onUpdateFn = onUpdateRef.current
    if (!onUpdateFn) return
    const text = editedTextRef.current
    const updatedMessages = messagesRef.current.map(msg => {
      if (msg.id === messageId) {
        return {
          ...msg,
          parts: msg.parts?.map(part =>
            part.type === 'text'
              ? { ...part, text }
              : part
          )
        }
      }
      return msg
    })

    onUpdateFn(updatedMessages)
    setEditingMessageId(null)
    setEditedText("")
  }

  const todoToolType = 'tool-todo_write';

  // 1. Find all message indices that contain the specified tool part
  const todoMessageIndices = messages
    ?.map((message, index) => ({
      index,
      hasTodoPart: message.parts?.some(part => part.type.toLowerCase() === todoToolType)
    }))
    .filter(item => item.hasTodoPart)
    .map(item => item.index) ?? [];

  // 2. Determine which messages to keep and which to filter out
  let filteredMessages = messages;

  if (todoMessageIndices.length > 1) {
    // If there is more than one message with the todo part, filter out all but the last one.
    const lastIndex = todoMessageIndices[todoMessageIndices.length - 1];

    // Create a Set of indices to be removed for quick lookup
    const indicesToRemove = new Set(todoMessageIndices.filter(index => index !== lastIndex));

    filteredMessages = messages?.filter((_, index) => !indicesToRemove.has(index));
  }

  // Use filteredMessages in the rendering logic
  const messagesToRender = filteredMessages;

  const [currentTextIndex, setCurrentTextIndex] = useState(0);
  // Streaming placeholder (item 39 / U10): the ai-elements Shimmer animates
  // continuously, so honor prefers-reduced-motion with a static line instead.
  const prefersReducedMotion = useReducedMotion();

  useEffect(() => {
    const interval = setInterval(() => {
      setCurrentTextIndex((prevIndex) => (prevIndex + 1) % STREAMING_PLACEHOLDER_KEYS.length);
    }, 3000);

    return () => clearInterval(interval);
  }, []);


  // Find the index of the last assistant message
  const lastAssistantMessageIndex = messagesToRender?.map((msg, idx) =>
    msg.role === 'assistant' ? idx : -1
  ).filter(idx => idx !== -1).pop() ?? -1;

  // First user message AFTER each index (collapses answered question_ask
  // parts) — one reverse pass instead of the per-item slice().find().
  const nextUserMessageByIndex: (UIMessage | undefined)[] = []
  {
    let nextUser: UIMessage | undefined
    for (let i = (messagesToRender?.length ?? 0) - 1; i >= 0; i--) {
      nextUserMessageByIndex[i] = nextUser
      const candidate = messagesToRender![i]
      if (candidate.role === "user") nextUser = candidate
    }
  }

  return (
    <>
      {messagesToRender?.map((message, messageIndex) => {
        // Kept verbatim from the legacy body: compared against the UNfiltered
        // messages length, not messagesToRender.
        const isLastMessage = messageIndex === messages.length - 1;
        // In the demo, the retrieval card carries its own searching state
        // while the transport holds the tool call (ContextSearchResults);
        // the rotating placeholder underneath it would be a second, competing
        // status line in the one beat the tour narrates as "watch it search".
        const demoSearching =
          isDemoMode() &&
          (message.parts ?? []).some(
            (p: any) =>
              typeof p?.type === "string" &&
              p.type.toLowerCase().includes("context_search") &&
              (p.state === "input-streaming" || p.state === "input-available"),
          );
        const showsStreamingPlaceholder =
          status !== "ready" && status !== "error" && isLastMessage && message.role === "assistant" && !demoSearching;
        return (
          <MessageItem
            key={message.id}
            message={message}
            agent={agent}
            className={className}
            config={config}
            status={status}
            isFirstMessage={messageIndex === 0}
            isLastMessage={isLastMessage}
            isLastAssistantMessage={messageIndex === lastAssistantMessageIndex}
            nextUserMessage={nextUserMessageByIndex[messageIndex]}
            showActions={showActions}
            showEdit={showEdit}
            showRemove={showRemove}
            showTokens={showTokens}
            writeAccess={writeAccess}
            ttsEnabled={ttsEnabled}
            ttsState={ttsStateByMessage[message.id] ?? "idle"}
            isEditing={editingMessageId === message.id}
            anyEditing={editingMessageId !== null}
            editedText={editingMessageId === message.id ? editedText : ""}
            streamingLabel={showsStreamingPlaceholder ? t(`streaming.${STREAMING_PLACEHOLDER_KEYS[currentTextIndex]}`) : null}
            prefersReducedMotion={prefersReducedMotion}
            onEditTextChange={setEditedText}
            onStartEdit={handleStartEdit}
            onCancelEdit={handleCancelEdit}
            onConfirmEdit={handleConfirmEdit}
            onRemoveMessage={handleRemove}
            onTtsClick={handleTtsClick}
            handleFeedback={handleFeedback}
            onRegenerate={onRegenerate}
            addToolApprovalResponse={addToolApprovalResponse}
            addToContext={addToContext}
            onQuestionAnswer={onQuestionAnswer}
            setMessages={setMessages}
            UntypedToolPartComponent={UntypedToolPartComponent}
            GroupedToolPartComponent={GroupedToolPartComponent}
            ToolTraceComponent={ToolTraceComponent}
            MemoryStackComponent={MemoryStackComponent}
            RecalledMemoriesComponent={RecalledMemoriesComponent}
            ClaimCheckComponent={ClaimCheckComponent}
            AgentVisualComponent={AgentVisualComponent}
          />
        );
      })}
    </>
  )
}

const STREAMING_PLACEHOLDER_KEYS = ["thinking", "researching", "planning", "generating", "writing", "responding", "finishingUp", "almostThere", "justAMoment"] as const

interface MessageItemProps {
  message: UIMessage
  agent?: Agent
  className?: string
  config?: MessageRendererProps["config"]
  status: NonNullable<MessageRendererProps["status"]>
  isFirstMessage: boolean
  isLastMessage: boolean
  isLastAssistantMessage: boolean
  /** First user message after this one — collapses an answered question_ask. */
  nextUserMessage: UIMessage | undefined
  showActions: boolean
  showEdit: boolean
  showRemove: boolean
  showTokens: boolean
  writeAccess: boolean
  ttsEnabled: boolean
  ttsState: TTSState
  isEditing: boolean
  anyEditing: boolean
  /** Only populated while this message is the one being edited. */
  editedText: string
  /** Non-null only on the message showing the streaming placeholder line. */
  streamingLabel: string | null
  prefersReducedMotion: boolean | null
  onEditTextChange: (text: string) => void
  onStartEdit: (messageId: string, currentText: string) => void
  onCancelEdit: () => void
  onConfirmEdit: (messageId: string) => void
  onRemoveMessage: (messageId: string) => void
  onTtsClick: (message: UIMessage) => void
  handleFeedback?: MessageRendererProps["handleFeedback"]
  onRegenerate?: () => void
  addToolApprovalResponse?: ChatAddToolApproveResponseFunction
  addToContext?: (item: any) => void
  onQuestionAnswer?: (questionId: string, answerId: string, answerText: string) => void
  setMessages?: MessageRendererProps["setMessages"]
  UntypedToolPartComponent?: MessageRendererProps["UntypedToolPartComponent"]
  GroupedToolPartComponent?: MessageRendererProps["GroupedToolPartComponent"]
  ToolTraceComponent?: MessageRendererProps["ToolTraceComponent"]
  MemoryStackComponent?: MessageRendererProps["MemoryStackComponent"]
  RecalledMemoriesComponent?: MessageRendererProps["RecalledMemoriesComponent"]
  ClaimCheckComponent?: MessageRendererProps["ClaimCheckComponent"]
  AgentVisualComponent?: React.ComponentType<any>
}

/**
 * One conversation message. Memoized with a custom comparator
 * (message-renderer-tool-data.ts) so that finished messages skip re-rendering
 * entirely during streaming — the AI SDK only replaces the object identity of
 * the in-progress message, every other element of `messages` is reference-
 * stable across stream ticks. Handler props are excluded from the comparison;
 * they are safe to call from an older render because everything mutable they
 * touch is read through refs in MessageRenderer.
 */
const MessageItem = memo(function MessageItem({
  message,
  agent,
  className,
  config,
  status,
  isFirstMessage,
  isLastMessage,
  isLastAssistantMessage,
  nextUserMessage,
  showActions,
  showEdit,
  showRemove,
  showTokens,
  writeAccess,
  ttsEnabled,
  ttsState,
  isEditing,
  anyEditing,
  editedText,
  streamingLabel,
  prefersReducedMotion,
  onEditTextChange,
  onStartEdit,
  onCancelEdit,
  onConfirmEdit,
  onRemoveMessage,
  onTtsClick,
  handleFeedback,
  onRegenerate,
  addToolApprovalResponse,
  addToContext,
  onQuestionAnswer,
  setMessages,
  UntypedToolPartComponent,
  GroupedToolPartComponent,
  ToolTraceComponent,
  MemoryStackComponent,
  RecalledMemoriesComponent,
  ClaimCheckComponent,
  AgentVisualComponent,
}: MessageItemProps) {
  // Parsed tool-part data keyed by toolCallId + state: the SDK deep-clones
  // the streaming message's parts every tick, so caching by part reference
  // would never hit. Terminal-state parts are immutable — see
  // message-renderer-tool-data.ts.
  const toolDataCacheRef = useRef<ToolDataCache>(new Map())

  // Runs of identical consecutive tool calls collapse into ONE card — the
  // parallel fan-out case (20 x jira_get_issue in a single step: 20 approval
  // clicks, then 20 "Completed" cards to scroll past). A group degrades back
  // to individual parts when the surface passed no group renderer, or when a
  // member needs one of the bespoke output-shape renderers below (image
  // widget / inline image), which a collapsed group card would swallow.
  // Keep credential and OAuth requests on the per-part path so that the
  // connect card stays actionable and the trace cannot show its payload.
  //
  // computeUntypedToolData runs through the shared cache, so a degraded group
  // costs nothing extra: the main render path hits the same `ut:` entries.
  const canGroup = !!(
    GroupedToolPartComponent && agent && addToContext && addToolApprovalResponse
  )
  // The trace card needs nothing but the parts — it is read-only (pending
  // approvals never enter a trace), so it only waits on its own renderer.
  const canTrace = !!ToolTraceComponent
  const renderUnits = useMemo<RenderUnit<any>[]>(
    () => {
      // Output-shape check shared by both passes. Same key shape as the
      // single-part path below, so a degraded group reuses those entries
      // instead of computing twice.
      // Reuse the parsed results for counts, exit codes and expanded rows.
      // Traces span step boundaries, so offsets within a trace aren't message indices.
      const normalized = new Map<DynamicToolUIPart, DynamicToolUIPart>()
      const rendersInline = (part: DynamicToolUIPart, index: number) => {
        const data = getCachedToolData(
          toolDataCacheRef.current,
          `ut:${part.toolCallId ?? `${message.id}-${index}`}`,
          part,
          () => computeUntypedToolData(part),
        )
        if (data.part !== part) normalized.set(part, data.part)
        return data.ok && !data.authRequest && !data.imageWidget && !data.imageInline
      }
      const grouped = expandUngroupableUnits<any>(
        groupRenderUnits<any>(message.parts as any[]),
        (part, index) => canGroup && rendersInline(part, index),
      )
      const units = canTrace ? traceRenderUnits<any>(grouped, rendersInline) : grouped
      if (!normalized.size) return units
      return units.map(unit => unit.kind === "part" ? unit : {
        ...unit,
        parts: unit.parts.map(part => normalized.get(part) ?? part),
      })
    },
    [message.parts, message.id, canGroup, canTrace],
  )

  const messageMetadata = message.metadata as any

        // Compaction checkpoint (context-window management spec §5c): render
        // as a divider, not a bubble. Deliberately outside <Message> so none
        // of the actions (edit/remove/retry) apply — removing a checkpoint
        // would silently restore an oversized model view.
        if (messageMetadata?.compaction) {
          const compaction = messageMetadata.compaction as {
            originalTokens?: number;
            summaryTokens?: number;
          };
          const fmt = (n?: number) =>
            typeof n === "number" ? Intl.NumberFormat("en-US", { notation: "compact" }).format(n) : "?";
          const summaryText = message.parts
            ?.filter((part: any) => part.type === "text")
            .map((part: any) => part.text)
            .join("\n")
            .replace(/^\[Conversation summary — earlier messages were compacted\]\n*/, "");
          return (
            <div key={message.id} className="my-6 w-full" role="note" aria-label="Conversation compacted">
              <div className="flex items-center gap-3 text-xs text-muted-foreground">
                <div className="h-px flex-1 bg-border" aria-hidden="true" />
                <span className="shrink-0">Conversation compacted — older messages summarized</span>
                <div className="h-px flex-1 bg-border" aria-hidden="true" />
              </div>
              <details className="mx-auto mt-2 max-w-xl rounded-md border bg-muted/30 px-3 py-2 text-xs">
                <summary className="cursor-pointer text-muted-foreground">
                  Summary ({fmt(compaction.originalTokens)} → {fmt(compaction.summaryTokens)} tokens)
                </summary>
                <div className="mt-2 whitespace-pre-wrap text-foreground">{summaryText}</div>
              </details>
            </div>
          );
        }

        // iterate through all parts and find the ones that have a type of 'text' and contain '<file name="', if so
        // extract the filename and content, and return an array of objects with the filename and content
        // Remove the <file name="...">...</file> from the text and return the text without the file parts
        const files: { s3Key: string, content: string }[] = message.parts?.filter(
          (part) => part.type === 'text' &&
            part.text?.includes('<file name="')
        )?.flatMap((part) => {
          const fileParts = (part as any).text.match(/<file name="([^"]+)">([^<]+)<\/file>/g);
          return fileParts?.map((filePart) => {
            const s3Key = filePart.match(/<file name="([^"]+)">/)?.[1] ?? '';
            const content = filePart.match(/<file name="([^"]+)">([^<]+)<\/file>/)?.[2] ?? '';
            return { s3Key, content } as { s3Key: string, content: string };
          }) ?? []
        }) ?? [];

        // Stacking pre-pass (spec §4.1): consecutive pending memory_remember
        // approvals render under one "Save all" bar via MemoryStackComponent.
        // memoryStackFirstIndex maps a stack's first part index to the full
        // list of part indices it covers; memoryStackSuppressedIndices holds
        // every OTHER index in that stack (rendered as null — the stack
        // already rendered them). Computed only when the stack will actually
        // render (MemoryStackComponent + agent + addToolApprovalResponse all
        // present, the exact guard the render below requires) — otherwise
        // the set stays empty and every part falls through to the normal
        // per-part path, so nothing silently vanishes.
        const memoryStackFirstIndex = new Map<number, number[]>()
        const memoryStackSuppressedIndices = new Set<number>()
        if (MemoryStackComponent && agent && addToolApprovalResponse) {
          for (const group of groupRememberParts((message.parts ?? []) as Record<string, unknown>[])) {
            if (group.kind !== "stack") continue
            memoryStackFirstIndex.set(group.indices[0], group.indices)
            group.indices.slice(1).forEach((idx) => memoryStackSuppressedIndices.add(idx))
          }
        }

        const messageElement = (
          <Message
            className={cn(
              message.role === 'assistant' && (
                config?.customAssistantClassnames ? config?.customAssistantClassnames : ''
              ),
              isFirstMessage && (
                config?.marginTopFirstMessage ? config?.marginTopFirstMessage : 'mt-12'
              ), className
            )}
            from={message.role}
            key={message.id}
          >
            <MessageContent id={"message_id_" + message.id}>
              {renderUnits.map((unit) => {

                // A group unit only survives the pre-pass when canGroup held,
                // so every prop below is present; the guard re-states that for
                // the type checker rather than asserting non-null.
                if (unit.kind === 'tool-trace') {
                  if (!ToolTraceComponent) return null
                  return (
                    <ToolTraceComponent
                      key={`tt-${message.id}-${unit.startIndex}`}
                      parts={unit.parts}
                    />
                  )
                }

                if (unit.kind === 'tool-group') {
                  if (
                    !GroupedToolPartComponent ||
                    !agent ||
                    !addToContext ||
                    !addToolApprovalResponse
                  ) {
                    return null
                  }
                  return (
                    <GroupedToolPartComponent
                      key={`tg-${message.id}-${unit.startIndex}`}
                      agent={agent}
                      toolType={unit.type}
                      parts={unit.parts}
                      addToContext={addToContext}
                      addToolApprovalResponse={addToolApprovalResponse}
                    />
                  )
                }

                const part = unit.part
                const i = unit.index

                if (MemoryStackComponent) {
                  if (memoryStackSuppressedIndices.has(i)) return null
                  const stackIndices = memoryStackFirstIndex.get(i)
                  if (stackIndices && agent && addToolApprovalResponse) {
                    return (
                      <MemoryStackComponent
                        key={`mem-stack-${message.id}-${i}`}
                        parts={stackIndices.map((idx) => message.parts![idx] as DynamicToolUIPart)}
                        agent={agent}
                        addToolApprovalResponse={addToolApprovalResponse}
                      />
                    )
                  }
                }

                if (part.type === 'step-start') {
                  return null
                }

                if (part.type === 'text') {

                  let text = part.text.replace(/<file name="([^"]+)">([^<]+)<\/file>/g, '');

                  // Render structured answer responses from the question_ask tool
                  const answerMatch = text.match(/^\[answer:(.+)\]$/s);
                  if (answerMatch) {
                    const cleanLabel = (raw: string) =>
                      camelCaseToLabel(raw.replace(/_/g, ' ').trim());
                    const answers = answerMatch[1]
                      .split(',')
                      .map((s) => cleanLabel(s.trim()))
                      .filter(Boolean);
                    return (
                      <div
                        key={`${message.id}-${i}`}
                        className="flex flex-wrap gap-1.5 py-1"
                      >
                        {answers.map((answer) => (
                          <span
                            key={answer}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-sm bg-primary/10 text-primary font-medium"
                          >
                            <CheckIcon className="h-3 w-3 shrink-0" />
                            {answer}
                          </span>
                        ))}
                      </div>
                    );
                  }

                  // Check if text contains JSON citations
                  // Create a more robust regex that matches all field orders
                  const flexibleCitationRegex = /\{[^}]*?item_name\s*:\s*[^,}]+[^}]*?\}/g;
                  const webSearchCitationRegex = /\{[^}]*?url\s*:\s*[^,}]+[^}]*?\}/g;
                  const hasKnowledgeSourceCitations = flexibleCitationRegex.test(text);
                  const hasWebSearchCitations = webSearchCitationRegex.test(text);

                  if (hasKnowledgeSourceCitations) {
                    // Transform JSON citations into cite-marker format
                    text = text.replace(/\{([^}]+)\}/g, (match, content) => {
                      // Check if this looks like a citation object
                      if (!content.includes('item_name')) {
                        return match; // Not a citation, keep original
                      }

                      try {
                        // Parse all fields from the citation object
                        const fields: Record<string, string> = {};
                        const fieldPattern = /(\w+)\s*:\s*([^,}]+?)(?:,|$)/g;
                        let fieldMatch: RegExpExecArray | null;

                        while ((fieldMatch = fieldPattern.exec(content)) !== null) {
                          fields[fieldMatch[1].trim()] = fieldMatch[2].trim();
                        }

                        // Extract required fields
                        const itemName = fields.item_name;
                        const itemId = fields.item_id;
                        const context = fields.context || ''; // Context can be empty
                        const chunkId = fields.chunk_id;
                        const chunkIndex = fields.chunk_index;

                        // Validate that we have all required fields (context and chunk_index are optional)
                        if (itemName && itemId) {
                          // Create citation string: item_name|item_id|chunk_id|chunk_index|context
                          const knowledgeSourceCitationData = `${itemName}|${itemId}|${chunkId || ''}|${chunkIndex || ''}|${context}`;
                          return `<cite-marker-knowledge-source data-citation="${encodeURIComponent(knowledgeSourceCitationData)}"></cite-marker-knowledge-source>`;
                        }

                        return match; // Missing required fields, keep original
                      } catch (error) {
                        console.error('Error parsing citation:', error);
                        return match; // Keep original on error
                      }
                    });
                  }

                  if (hasWebSearchCitations) {
                    text = text.replace(/\{([^}]+)\}/g, (match, content) => {
                      // Check if this looks like a citation object
                      if (!content.includes('url:')) {
                        return match; // Not a citation, keep original
                      }

                      try {
                        // Parse fields more carefully to handle commas in values
                        // Match pattern: field_name: value (where value continues until we hit ", next_field:" or "}")
                        const fields: Record<string, string> = {};
                        const fieldPattern = /(\w+)\s*:\s*(.*?)(?=,\s*\w+\s*:|$)/g;
                        let fieldMatch: RegExpExecArray | null;

                        while ((fieldMatch = fieldPattern.exec(content)) !== null) {
                          const key = fieldMatch[1].trim();
                          const value = fieldMatch[2].trim().replace(/,$/, ''); // Remove trailing comma if present
                          fields[key] = value;
                        }

                        // Extract required fields
                        const url = fields.url;
                        const title = fields.title;
                        const snippet = fields.snippet;

                        // Validate that we have all required fields
                        if (url && title && snippet) {
                          // Create citation string using a delimiter that's unlikely to appear in the content
                          // Using ⟪⟫ as delimiter since it's rare in text
                          const webSearchCitationData = `${url}⟪⟫${title}⟪⟫${snippet}`;
                          return `<cite-marker-web-search data-citation="${encodeURIComponent(webSearchCitationData)}"></cite-marker-web-search>`;
                        }

                        return match; // Missing required fields, keep original
                      } catch (error) {
                        console.error('Error parsing citation:', error);
                        return match; // Keep original on error
                      }
                    });
                  }

                  return <Fragment key={`txt-${message.id}-${i}`}>
                    {isEditing ? (
                      <div className="items-center gap-2" key={`${message.id}-${i}` + "_edit"}>
                        <div>
                          <Textarea
                            value={editedText}
                            rows={3}
                            onChange={(e) => onEditTextChange(e.target.value)}
                            className="flex-1 w-full max-w-full resize-none"
                            autoFocus
                          />
                        </div>
                        <div className="flex items-center gap-2 justify-end mt-2">
                          <Button
                            size="sm"
                            variant="outline"
                            className="text-destructive"
                            onClick={onCancelEdit}>
                            <span className="text-destructive">Cancel</span>
                            <XIcon className="size-4 ml-2 text-destructive" />
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            className="text-green-500"
                            onClick={() => onConfirmEdit(message.id)}>
                            <span className="text-green-500">Confirm</span>
                            <CheckIcon className="size-4 ml-2 text-green-500" />
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <div className="relative" key={`${message.id}-${i}` + "_response_wrapper"}>
                        {/* chunked: block-level memoization — the streaming
                            text only re-parses its growing last block per
                            tick instead of the whole document. */}
                        <Response className="chat-response-container" chunked>
                          {text}
                        </Response>
                      </div>
                    )}
                  </Fragment>
                }

                if (part.type?.toLowerCase() === 'tool-todo_write') {
                  const dynamicToolPart = part as any;
                  const output = dynamicToolPart.output as {
                    result: {
                      content: string
                      status: "pending" | "in_progress" | "completed" | "cancelled"
                      priority: "high" | "medium" | "low"
                      id: string
                    }[]
                  };
                  if (!output?.result) {
                    return null;
                  }
                  const state: "input-streaming" | "input-available" | "output-available" | "output-error" = dynamicToolPart.state;
                  return (
                    <TodoList todos={output.result} showPriority={true} state={state} />
                  )
                }

                // Approval / denial states fall through to the generic card, which
                // owns the approval buttons.
                if (isDocumentReadingPart(part) && !['approval-requested', 'approval-responded', 'output-denied'].includes((part as any).state)) {
                  return (
                    <DocumentReading
                      key={`${message.id}-${i}`}
                      part={part as DocumentReadingPart}
                      streaming={
                        status !== "ready" && status !== "error" && isLastMessage && message.role === 'assistant'
                      }
                    />
                  )
                }

                if (part.type?.toLowerCase() === 'tool-question_ask') {
                  const dynamicToolPart = part as any;
                  let rawOutput = dynamicToolPart.output;
                  if (typeof rawOutput === "string") {
                    try { rawOutput = JSON.parse(rawOutput); } catch { return null; }
                  }
                  let result = rawOutput?.result;
                  if (typeof result === "string") {
                    try { result = JSON.parse(result); } catch { return null; }
                  }
                  if (!result) return null;

                  const questionData = result as {
                    questionId: string;
                    question: string;
                    answerOptions: { id: string; text: string }[];
                    status: string;
                  };

                  const isAnswered = !!nextUserMessage;

                  const answeredText = nextUserMessage?.parts
                    ?.find((p) => p.type === "text")
                    ?.text ?? undefined;

                  if (isAnswered) {
                    return undefined;
                  }

                  return (
                    <QuestionAsk
                      key={`${message.id}-${i}`}
                      questionId={questionData.questionId}
                      question={questionData.question}
                      answerOptions={questionData.answerOptions}
                      isAnswered={isAnswered}
                      answeredText={answeredText}
                      onAnswer={(answerId, answerText) =>
                        onQuestionAnswer?.(questionData.questionId, answerId, answerText)
                      }
                      disabled={
                        !onQuestionAnswer ||
                        status === "submitted" ||
                        status === "streaming" ||
                        isAnswered
                      }
                    />
                  );
                }

                if (part.type?.toLowerCase() === 'tool-todo_read') {
                  return null;
                }

                if (
                  part.type?.toLowerCase().includes('context_search') &&
                  // Approval states deliberately fall through to the generic
                  // tool branch below: UntypedToolPartComponent renders the
                  // rebuilt tool-call approval card (theme tokens, corrected
                  // button hierarchy, controller-backed "Allow for this chat"
                  // — design/pages/chat.md item 50 / U4). The legacy
                  // components/tool-call-approval.tsx is retired.
                  (part as any)?.state !== 'approval-requested' &&
                  (part as any)?.state !== 'approval-responded'
                ) {

                  const dynamicToolPart = part as any;
                  const data = getCachedToolData(
                    toolDataCacheRef.current,
                    `cs:${dynamicToolPart.toolCallId ?? `${message.id}-${i}`}`,
                    dynamicToolPart,
                    () => computeContextSearchData(dynamicToolPart),
                  );
                  if (data === null) {
                    // Output's `result` is not valid JSON — treated as text.
                    return null;
                  }
                  const contextSearchStreaming =
                    status !== "ready" && status !== "error" && isLastMessage && message.role === 'assistant';
                  return (
                    <Fragment key={`cs-${message.id}-${i}`}>
                      <ReasoningVisualisation
                        reasoning={data.reasoning}
                        streaming={contextSearchStreaming}
                      />
                      <ContextSearchResults
                        key={`${message.id}-${i}`}
                        input={dynamicToolPart.input}
                        state={dynamicToolPart.state}
                        contextNames={data.contextNames}
                        streaming={contextSearchStreaming}
                        items={data.items}
                        totalChunks={data.totalChunks}
                      />
                      {data.metricsLine && (
                        <div className="mt-1 text-xs text-muted-foreground">{data.metricsLine}</div>
                      )}
                    </Fragment>
                  )
                }

                if (part.type.startsWith('tool-') || part.type === 'dynamic-tool') {
                  // Single normalization pass for the generic tool part
                  // (legacy code parsed the output once for the image-shape
                  // check and again for the untyped renderer), cached across
                  // stream ticks for terminal states.
                  const untypedToolPart = part as DynamicToolUIPart
                  const callId = untypedToolPart.toolCallId
                  const data = getCachedToolData(
                    toolDataCacheRef.current,
                    `ut:${callId ?? `${message.id}-${i}`}`,
                    untypedToolPart,
                    () => computeUntypedToolData(untypedToolPart),
                  );

                  const isScreenshot = part.type === `tool-${SIDEKICK_TOOL_NAMES.artifactScreenshot}` ||
                    (part.type === "dynamic-tool" && part.toolName === SIDEKICK_TOOL_NAMES.artifactScreenshot)
                  if (isScreenshot && !["approval-requested", "approval-responded", "output-denied"].includes(data.part.state)) {
                    return (
                      <ArtifactScreenshot
                        key={callId}
                        part={data.part}
                        streaming={status !== "ready" && status !== "error" && isLastMessage && message.role === "assistant"}
                      />
                    )
                  }

                  // Image generation tool results carry one of two shapes:
                  //  - { type: 'image_generation_widget', ... }: open the
                  //    interactive widget (current image_generation tool).
                  //  - { type: 'image_generation', url, ... }: render the
                  //    inline result rendered by the older per-model tool.
                  //    Kept so historical messages still render.
                  if (data.imageWidget) {
                    return (
                      <ImageGenerationWidget
                        key={`${message.id}-${i}`}
                        config={data.imageWidget}
                        setMessages={setMessages}
                      />
                    );
                  }
                  if (data.imageInline) {
                    return (
                      <ImageGenerationResult
                        key={`${message.id}-${i}`}
                        url={data.imageInline.url}
                        prompt={data.imageInline.prompt}
                        revisedPrompt={data.imageInline.revisedPrompt}
                        model={data.imageInline.model}
                      />
                    );
                  }

                  if (
                    UntypedToolPartComponent &&
                    addToContext &&
                    agent &&
                    addToolApprovalResponse
                  ) {
                    if (!data.ok) {
                      // Output's `result` is not valid JSON — treated as text.
                      return null;
                    }
                    return (
                      <Fragment key={`ut-${message.id}-${i}`}>
                        <ReasoningVisualisation
                          reasoning={data.reasoning}
                          streaming={status !== "ready" && status !== "error" && isLastMessage && message.role === 'assistant'}
                        />
                        <UntypedToolPartComponent
                          key={callId}
                          agent={agent}
                          addToolApprovalResponse={addToolApprovalResponse}
                          untypedToolPart={data.part}
                          callId={callId}
                          addToContext={addToContext}
                        />
                        {data.metricsLine && (
                          <div className="mt-1 text-xs text-muted-foreground">{data.metricsLine}</div>
                        )}
                      </Fragment>
                    )
                  }
                  // No untyped renderer wired (consumer didn't pass the full
                  // prop set) — fall through like the legacy branch did.
                }

                if (part.type === 'file') {
                  if (part.mediaType?.startsWith('image/')) {
                    return (
                      <Image
                        key={`${message.id}-${i}`}
                        src={part.url}
                        width={300}
                        height={300}
                        alt={"Generated image"}
                      />
                    )
                  }
                }

                if (part.type === 'source-url') {
                  return (
                    <Sources key={`${message.id}-${i}`} data-demo-id="chat-sources">
                      <SourcesTrigger
                        count={message.parts?.filter(
                          (part) => part.type === 'source-url'
                        ).length}
                      />
                      <SourcesContent key={`${message.id}`}>
                        {message.parts?.map((part, i) => {
                          switch (part.type) {
                            case 'source-url':
                              return (
                                <Source
                                  key={`${message.id}-${i}`}
                                  href={part.url}
                                  title={part.title}
                                />
                              )
                          }
                        })}
                      </SourcesContent>
                    </Sources>
                  )
                }

                if (part.type === 'reasoning') {
                  return (
                    <Reasoning
                      key={`${message.id}-${i}`}
                      className="w-full"
                      defaultOpen={false}
                      isStreaming={status === 'streaming'}
                    >
                      <ReasoningTrigger />
                      <ReasoningContent>{part.text}</ReasoningContent>
                    </Reasoning>
                  )
                }

                return null
              })}

              {files.length > 0 && (
                <div className="grid w-full max-w-full grid-cols-2 gap-2 mt-3 mb-3 sm:grid-cols-4">
                  {files.map((file) => (
                    <FileItem key={file.s3Key + "_file_item_" + message.id} s3Key={file.s3Key} onRemove={() => { }} active={false} disabled={false} />
                  ))}
                </div>
              )}

              {streamingLabel !== null && (
                <div
                  className="pointer-events-none py-1"
                  // The vendored Shimmer (read-only) paints with the Tailwind v4
                  // `--color-*` variable names; bridge them to this app's theme
                  // tokens locally so the line stays theme-correct in both modes.
                  style={{
                    "--color-background": "hsl(var(--background))",
                    "--color-muted-foreground": "hsl(var(--muted-foreground))",
                  } as CSSProperties}
                >
                  {prefersReducedMotion ? (
                    <span className="text-sm text-muted-foreground">
                      {streamingLabel}
                    </span>
                  ) : (
                    <Shimmer as="span" className="text-sm">
                      {streamingLabel}
                    </Shimmer>
                  )}
                </div>
              )}

              {message.role === 'assistant' && RecalledMemoriesComponent && agent && (
                <RecalledMemoriesComponent message={message} agent={agent} />
              )}

              {message.role === 'assistant' && ClaimCheckComponent && agent && (
                <ClaimCheckComponent message={message} agent={agent} />
              )}

              {(message.metadata as any)?.type !== 'placeholder' && (
                <MessageTime
                  value={messageMetadata?.createdAt}
                  className={cn("mt-1", message.role === 'user' && "text-right")}
                />
              )}

              {(
                ((showActions && message.role === 'assistant') || showEdit || showRemove) &&
                !anyEditing &&
                (message.metadata as any)?.type !== 'placeholder'
              ) && (
                  // T7 / item 55: hover-reveal is an enhancement only —
                  // gated behind hover-capable pointers; touch devices and
                  // the last assistant message keep the row always visible,
                  // and keyboard focus reveals it (focus-within).
                  <div className="mt-2">
                    {message.role === 'assistant' && trajectoryReuseFromMessage(message) && (
                      <TrajectoryReuseIndicator />
                    )}
                    <MessageActions
                      className={cn(
                        "mt-2 transition-opacity duration-150 motion-reduce:transition-none",
                        message.role === 'assistant' && !isLastAssistantMessage &&
                        // has-[[data-state=open]] keeps the row visible while a
                        // portaled child menu (Download) is open — hover and
                        // focus-within both leave the row in that state.
                        "[@media(hover:hover)_and_(pointer:fine)]:opacity-0 [@media(hover:hover)_and_(pointer:fine)]:group-hover:opacity-100 [@media(hover:hover)_and_(pointer:fine)]:group-focus-within:opacity-100 [@media(hover:hover)_and_(pointer:fine)]:has-[[data-state=open]]:opacity-100"
                      )}
                    >
                      {(showActions && message.role === 'assistant' && onRegenerate) && (
                        <MessageAction
                          className="mr-1"
                          onClick={() => onRegenerate()}
                          label="Retry"
                          disabled={!writeAccess}
                        >
                          <RefreshCcwIcon className="size-3" />
                        </MessageAction>
                      )}
                      {showActions && message.role === 'assistant' && (
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <MessageAction className="mr-1" label="Copy">
                              <CopyIcon className="size-3" />
                            </MessageAction>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="start">
                            <DropdownMenuItem onClick={() => void copyMessage(message)}>
                              Copy
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onClick={() => void copyMessage(message, { withoutSources: true })}
                            >
                              Copy without sources
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      )}
                      {ttsEnabled && showActions && message.role === 'assistant' && (
                        <MessageAction
                          className="mr-1"
                          onClick={() => onTtsClick(message)}
                          label={
                            ttsState === "playing"
                              ? "Pause"
                              : ttsState === "paused"
                                ? "Resume"
                                : "Read aloud"
                          }
                        >
                          {ttsState === "loading" && <Loader2 className="size-3 animate-spin" />}
                          {ttsState === "playing" && <Pause className="size-3" />}
                          {(ttsState === "idle" || ttsState === "paused") && <Volume2 className="size-3" />}
                        </MessageAction>
                      )}
                      {showActions && message.role === 'assistant' && (
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <MessageAction className="mr-1" label="Download">
                              <DownloadIcon className="size-3" />
                            </MessageAction>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="start">
                            <DropdownMenuItem onClick={() => downloadMessage(message, 'html')}>
                              Formatted (HTML)
                            </DropdownMenuItem>
                            <DropdownMenuItem onClick={() => downloadMessage(message, 'md')}>
                              Markdown
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      )}
                      {showEdit && message.role === 'user' && (
                        <MessageAction
                          className="mr-1"
                          label="Edit"
                          onClick={() => onStartEdit(
                            message.id,
                            message.parts?.map((part: any) => part?.text || "").join('\n')
                          )}
                        >
                          <EditIcon className="size-3" />
                        </MessageAction>
                      )}
                      {showRemove && (
                        <MessageAction
                          className="mr-1"
                          label="Remove"
                          onClick={() => onRemoveMessage(message.id)}
                        >
                          <Trash2Icon className="size-3" />
                        </MessageAction>
                      )}
                      {
                        agent?.feedback && (
                          <>
                            <MessageAction
                              className="mr-1"
                              label="Good response"
                              onClick={() => handleFeedback?.(message.id, 'positive')}
                            >
                              <ThumbsUp className="size-3" />
                            </MessageAction>
                            <MessageAction
                              className="mr-1"
                              label="Bad response"
                              onClick={() => handleFeedback?.(message.id, 'negative')}
                            >
                              <ThumbsDown className="size-3" />
                            </MessageAction>
                          </>
                        )
                      }
                      {(showTokens && message.role === 'assistant' && messageMetadata?.totalTokens) && (
                        <small className="text-muted-foreground">
                          {Intl.NumberFormat('en-US').format(messageMetadata?.totalTokens)} tokens
                          {(typeof messageMetadata?.inputTokens === 'number' && typeof messageMetadata?.outputTokens === 'number') &&
                            ` · ${Intl.NumberFormat('en-US').format(messageMetadata.inputTokens)} in / ${Intl.NumberFormat('en-US').format(messageMetadata.outputTokens)} out`}
                        </small>
                      )}
                    </MessageActions>
                  </div>
                )}
            </MessageContent>
          </Message >
        );

        // Wrap the last assistant message with AgentVisual on the left
        if (isLastAssistantMessage && message.role === 'assistant' && AgentVisualComponent && agent) {
          return (
            <div className="flex items-start gap-3 w-full">
              <div className="shrink-0 mt-1">
                <AgentVisualComponent agent={agent} status={status} className="w-12 h-12" />
              </div>
              {messageElement}
            </div>
          );
        }

        return messageElement;
}, messageItemPropsEqual)

const getToolPreview = (input: any): string | null => {
  if (!input || typeof input !== 'object') return null;
  if (typeof input.path === 'string') return input.path;
  if (typeof input.file_path === 'string') return input.file_path;
  if (typeof input.filename === 'string') return input.filename;
  if (typeof input.command === 'string') return input.command;
  if (typeof input.query === 'string') return input.query;
  if (typeof input.url === 'string') return input.url;
  if (typeof input.question === 'string') return input.question;
  if (typeof input.prompt === 'string') return input.prompt;
  if (typeof input.text === 'string') return input.text;
  const firstStringValue = Object.values(input).find(
    (v) => typeof v === 'string' && v.length > 0 && v.length < 300
  );
  return typeof firstStringValue === 'string' ? firstStringValue : null;
};

const parseToolOutput = (output: any): any => {
  if (output == null) return null;
  // Auth short-circuit payloads (nonce + submitUrl) must never render in a
  // chip — the credential card owns this shape (spec 2026-07-22 §2.2).
  if (typeof output === 'object' && (output.credentialRequest || output.oauth?.authorizationUrl)) {
    return null;
  }
  if (typeof output === 'string') {
    try { return JSON.parse(output); } catch { return output; }
  }
  if (typeof output === 'object' && 'result' in output) {
    const result = (output as any).result;
    if (typeof result === 'string') {
      try { return JSON.parse(result); } catch { return result; }
    }
    return result;
  }
  if (typeof output === 'object' && 'content' in output && Object.keys(output).length === 1) {
    return (output as any).content;
  }
  return output;
};

const formatOutputForDisplay = (output: any): string => {
  if (output == null) return '';
  if (typeof output === 'string') return output;
  try {
    return JSON.stringify(output, null, 2);
  } catch {
    return String(output);
  }
};

const ToolCallChip = ({ tool }: { tool: { name: string; id: string; input: any; output: any } }) => {
  const [isOpen, setIsOpen] = useState(false);
  const preview = getToolPreview(tool.input);
  const parsedOutput = parseToolOutput(tool.output);
  const hasInput = tool.input && typeof tool.input === 'object' && Object.keys(tool.input).length > 0;
  const hasOutput = parsedOutput != null && parsedOutput !== '';
  const expandable = hasInput || hasOutput;

  return (
    <div className="border rounded-md bg-card/50 overflow-hidden">
      <button
        type="button"
        onClick={() => expandable && setIsOpen((v) => !v)}
        disabled={!expandable}
        className={cn(
          "w-full flex items-center gap-2 px-2 py-1.5 text-left transition-colors",
          expandable && "hover:bg-accent/40 cursor-pointer",
          !expandable && "cursor-default"
        )}
      >
        <div className="p-1 rounded bg-primary/10 shrink-0">
          <ToolIcon name={tool.name} variant="chip" />
        </div>
        <div className="flex-1 min-w-0 flex items-center gap-2">
          <span className="text-xs font-medium text-foreground shrink-0">
            {camelCaseToLabel(tool.name)}
          </span>
          {preview && (
            <span className="text-[11px] text-muted-foreground truncate font-mono">
              {preview}
            </span>
          )}
        </div>
        {expandable && (
          <ChevronDown
            className={cn(
              "size-3 text-muted-foreground shrink-0 transition-transform duration-200",
              isOpen && "rotate-180"
            )}
          />
        )}
      </button>
      {expandable && isOpen && (
        <div className="border-t px-2.5 py-2 space-y-2 bg-muted/20 animate-in fade-in slide-in-from-top-1 duration-200">
          {hasInput && (
            <div>
              <div className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground mb-1">
                Input
              </div>
              <pre className="text-[11px] font-mono bg-background/60 rounded p-2 whitespace-pre-wrap break-all max-h-48 overflow-auto border">
                {JSON.stringify(tool.input, null, 2)}
              </pre>
            </div>
          )}
          {hasOutput && (
            <div>
              <div className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground mb-1">
                Output
              </div>
              <pre className="text-[11px] font-mono bg-background/60 rounded p-2 whitespace-pre-wrap break-all max-h-48 overflow-auto border">
                {formatOutputForDisplay(parsedOutput)}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

const ReasoningVisualisation = ({
  reasoning,
  streaming
}: {
  streaming: boolean;
  reasoning: ToolReasoningStep[] | undefined;
}) => {
  const t = useTranslations("chat")
  const [showAllReasoning, setShowAllReasoning] = useState(false);

  // Render a single reasoning step
  const renderReasoningStep = (step: {
    text: string; tools: {
      name: string;
      id: string;
      input: any;
      output: any;
    }[]
  }, index: number, animate: boolean = true) => (
    <div
      key={index}
      className={cn(
        "flex items-start gap-2",
        animate && "animate-in fade-in slide-in-from-left-3 duration-500"
      )}
      style={animate ? { animationDelay: `${index * 100}ms`, animationFillMode: 'backwards' } : undefined}
    >
      <div
        className={cn(
          "w-5 h-5 rounded-full bg-primary/10 flex items-center justify-center text-[10px] font-medium text-primary shrink-0 mt-0.5",
          animate && "animate-in zoom-in duration-300"
        )}
        style={animate ? { animationDelay: `${index * 100 + 200}ms`, animationFillMode: 'backwards' } : undefined}
      >
        {index + 1}
      </div>
      <div className="flex-1 min-w-0 space-y-1.5">
        {step.text && (
          <div className="text-muted-foreground text-xs leading-relaxed">
            {step.text}
          </div>
        )}
        {step.tools.length > 0 && (
          <div
            className={cn(
              "space-y-1",
              animate && "animate-in fade-in duration-300"
            )}
            style={animate ? { animationDelay: `${index * 100 + 400}ms`, animationFillMode: 'backwards' } : undefined}
          >
            {step.tools.map((tool) => (
              <ToolCallChip key={tool.id} tool={tool} />
            ))}
          </div>
        )}
      </div>
    </div>
  );

  return (<>
    {/* Sequential Reasoning Steps Visualization */}
    {reasoning && reasoning.length > 0 && (
      <div className="mt-3 space-y-3">
        {streaming ? (
          // Show latest 5 steps while streaming with animations
          <>
            {reasoning.length > 5 && !showAllReasoning && (
              <button
                onClick={() => setShowAllReasoning(true)}
                className="flex items-center gap-2 text-xs text-muted-foreground hover:text-foreground transition-colors group w-full"
              >
                <div className="flex-1 border-t border-dashed border-muted-foreground/30 group-hover:border-foreground/30 transition-colors" />
                <span className="shrink-0">{t("reasoning.showAll", { count: reasoning.length - 5 })}</span>
                <div className="flex-1 border-t border-dashed border-muted-foreground/30 group-hover:border-foreground/30 transition-colors" />
              </button>
            )}
            {showAllReasoning
              ? reasoning.map((step, index) => renderReasoningStep(step, index, true))
              : reasoning.slice(-5).map((step, index) => {
                const actualIndex = reasoning.length - 5 + index;
                return renderReasoningStep(step, actualIndex >= 0 ? actualIndex : index, true);
              })
            }
          </>
        ) : (
          // Show collapsed view when not streaming
          <>
            {!showAllReasoning && reasoning.length > 1 && (
              <button
                onClick={() => setShowAllReasoning(true)}
                className="flex items-center gap-2 text-xs text-muted-foreground hover:text-foreground transition-colors group w-full"
              >
                <div className="flex-1 border-t border-dashed border-muted-foreground/30 group-hover:border-foreground/30 transition-colors" />
                <span className="shrink-0">{t("reasoning.showDetails", { count: reasoning.length })}</span>
                <div className="flex-1 border-t border-dashed border-muted-foreground/30 group-hover:border-foreground/30 transition-colors" />
              </button>
            )}

            {showAllReasoning && (
              // Show all steps without animation when expanded
              <>
                {reasoning.map((step, index) => renderReasoningStep(step, index, false))}
                {reasoning.length > 1 && (
                  <button
                    onClick={() => setShowAllReasoning(false)}
                    className="text-xs text-muted-foreground hover:text-foreground transition-colors ml-7"
                  >
                    Show less
                  </button>
                )}
              </>
            )}
          </>
        )}
      </div>
    )}
  </>)
}

const ContextSearchResults = ({
  streaming,
  contextNames,
  input,
  items,
  state,
  totalChunks,
}: {
  streaming: boolean;
  contextNames: string;
  input: Record<string, any>;
  items: ItemWithChunks[];
  totalChunks: number;
  state: "input-streaming" | "input-available" | "output-available" | "output-error" | "approval-requested" | "approval-responded"
}) => {

  // Collapsed in the product, open in the demo. The tour has a step that says
  // the assistant "shows its work" and points here; with the panel shut it
  // pointed at a closed box and showed nothing. Every other step works for a
  // visitor who only ever clicks Next, and this one did not.
  //
  // Demo-only rather than a new default: in real use this card sits in a long
  // conversation and opening every one of them by default would bury the
  // answers between them.
  const t = useTranslations("chat")
  const [isOpen, setIsOpen] = useState(isDemoMode());
  const [showAllItems, setShowAllItems] = useState(false);
  const uniqueContexts = new Set(items.map(item => item.context.name));
  const displayItems = showAllItems ? items : items.slice(0, 3);

  // The demo transport holds the stream after the tool call goes out
  // (lib/demo/chat-transport.ts). The product renders nothing until the
  // turn ends; the tour says "watch it search", so the demo shows the card
  // in a searching state during the hold, and shows the result as soon as
  // it lands rather than when the stream closes.
  const demo = isDemoMode();
  const searching = demo && (state === "input-streaming" || state === "input-available");
  const showResults = demo
    ? state === "output-available" && items?.length > 0
    : state === "output-available" && items?.length > 0 && !streaming;

  return (
    <>
      {searching && (
        <div className="my-3 border rounded-lg overflow-hidden bg-card" data-demo-id="chat-retrieval-searching">
          <div className="flex items-center gap-3 p-4">
            <div className="p-2 rounded-md bg-primary/10">
              <Search className="h-4 w-4 text-primary animate-pulse" />
            </div>
            {/* Plain text, not <Shimmer>: the shimmer paints with colour
                variables only the placeholder's wrapper defines, and rendered
                invisible here; the pulsing icon is the motion. */}
            <span className="text-sm font-medium text-muted-foreground">{SEARCHING_LABEL}</span>
          </div>
        </div>
      )}

      {
        showResults && (
          <div
            className="my-3 border rounded-lg overflow-hidden bg-card"
            data-demo-id="chat-retrieval"
          >
            <Collapsible open={isOpen} onOpenChange={setIsOpen}>
              <CollapsibleTrigger className="w-full">
                <div className="flex items-center justify-between p-4 hover:bg-accent/50 transition-colors">
                  <div className="flex items-center gap-3">
                    <div className="p-2 rounded-md bg-primary/10">
                      <Search className="h-4 w-4 text-primary" />
                    </div>
                    <div className="text-left">
                      <div className="font-medium text-sm flex items-center gap-2">
                        {t("retrieval.header", { contexts: contextNames })}
                      </div>
                      <div className="text-xs text-muted-foreground mt-1 flex items-center gap-2 flex-wrap">
                        {uniqueContexts.size > 0 && (
                          <span className="flex items-center gap-1">
                            <Database className="h-3 w-3" />
                            {t("retrieval.contexts", { count: uniqueContexts.size })}
                          </span>
                        )}
                        <span className="flex items-center gap-1">
                          <FileText className="h-3 w-3" />
                          {t("retrieval.items", { count: items.length })}
                        </span>
                        <span className="flex items-center gap-1">
                          <LayoutList className="h-3 w-3" />
                          {t("retrieval.chunks", { count: totalChunks })}
                        </span>
                      </div>

                    </div>
                  </div>
                  {isOpen ? (
                    <ChevronDown className="h-5 w-5 text-muted-foreground" />
                  ) : (
                    <ChevronRight className="h-5 w-5 text-muted-foreground" />
                  )}
                </div>
              </CollapsibleTrigger>

              <CollapsibleContent>
                <div className="border-t">
                  {/* Search Parameters */}
                  {(input && Object.keys(input).length > 0) && (
                    <div className="p-4 bg-muted/30 border-b">
                      <div className="text-xs font-medium text-muted-foreground mb-2">{t("retrieval.searchParams")}</div>
                      <div className="flex flex-wrap gap-2">
                        {Object.entries(input).map(([key, value]) => {
                          const knownKeys = ["userQuery", "importantKeyword", "relevantKeywords"] as const
                          const label = (knownKeys as readonly string[]).includes(key)
                            ? t(`retrieval.${key as typeof knownKeys[number]}`)
                            : `${camelCaseToLabel(key)}:`
                          return (
                            <Badge key={key} variant="outline" className="text-xs">
                              <span className="font-medium">{label}</span>
                              <span className="ml-1 font-normal">
                                {typeof value === 'object' ? JSON.stringify(value) : String(value)}
                              </span>
                            </Badge>
                          )
                        })}
                      </div>
                    </div>
                  )}

                  {/* Results Grid */}
                  <div className="p-4">
                    {items.length > 0 ? (
                      <>
                        <div className="grid grid-cols-1 md:grid-cols-1 lg:grid-cols-1 gap-3">
                          {displayItems.map((item) => (
                            <SearchResultItem key={item.id} item={item} />
                          ))}
                        </div>
                        {items.length > 3 && (
                          <div className="mt-4 text-center">
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                setShowAllItems(!showAllItems);
                              }}
                              className="text-sm text-primary hover:underline"
                            >
                              {showAllItems ? 'Show less' : `Show ${items.length - 3} more items`}
                            </button>
                          </div>
                        )}
                      </>
                    ) : (
                      <div className="text-center py-8 text-muted-foreground text-sm">
                        No items found.
                      </div>
                    )}
                  </div>
                </div>
              </CollapsibleContent>
            </Collapsible>
          </div>
        )}
    </>
  );
};

const SearchResultItem = ({ item }: { item: ItemWithChunks }) => {
  const t = useTranslations("chat")
  // The document date is shown in the UI locale; en-US here read "Aug 27, 2026" on a German screen.
  const locale = useLocale();
  const router = useRouter();

  const formatDate = (dateString?: string) => {
    if (!dateString) return null;
    const date = new Date(dateString);
    return date.toLocaleDateString(locale, { month: 'short', day: 'numeric', year: 'numeric' });
  };

  return (<Card className="group relative overflow-hidden hover:shadow-md transition-all duration-200 hover:border-primary/50 cursor-pointer" onClick={() => {
    // /data/[ctx] workspace opens the item via the `?item=` searchParam; the
    // legacy `/data/[ctx]/[item]` path was retired with the 2.11 redesign.
    router.push(`/data/${item.context.id}?item=${item.id}`);
  }}>
    <CardContent className="p-4">
      {/* Item Name */}
      <div className="mb-2">
        <h4 className="font-medium text-sm line-clamp-2">
          {item.name || "Untitled"}
        </h4>
      </div>

      {item.external_id && (
        <small className="text-xs text-muted-foreground">
          {isDemoMode() ? contextDisplayName(item.context.name) : item.context.name} {item.external_id && `| ${item.external_id}`} | {item.id}
        </small>
      )}

      {/* Metadata Section */}
      <div className="space-y-2 pt-2 border-t">
        {/* Context Type */}
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          {item.updatedAt && (
            <span className="text-xs text-muted-foreground whitespace-nowrap">
              {formatDate(item.updatedAt)}
            </span>
          )}
        </div>

        {/* Text Length Indicator */}
        {item.chunks && item.chunks.length > 0 && (
          <div className="flex items-center gap-1 text-xs text-muted-foreground">
            <span className="text-xs">• {t("retrieval.chunks", { count: item.chunks.length })}</span>
          </div>
        )}
        {/* TODO provide a dialog modal that allows the user to view the chunks */}
        {/* TODO if metadata includes a source file name, show a link to the file */}
      </div>
    </CardContent>
  </Card>)
}

const QuestionAsk = ({
  questionId: _questionId,
  question,
  answerOptions,
  isAnswered,
  answeredText,
  onAnswer,
  disabled,
}: {
  questionId: string;
  question: string;
  answerOptions: { id: string; text: string }[];
  isAnswered: boolean;
  answeredText?: string;
  onAnswer: (answerId: string, answerText: string) => void;
  disabled: boolean;
}) => {
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [submitted, setSubmitted] = useState(false);

  const toggle = (id: string) => {
    if (disabled || submitted) return;
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSubmit = () => {
    if (selectedIds.size === 0 || submitted) return;
    const selected = answerOptions.filter((o) => selectedIds.has(o.id));
    setSubmitted(true);
    onAnswer(
      Array.from(selectedIds).join(","),
      selected.map((o) => o.text).join(", "),
    );
  };

  // Collapsed view after local submission or when a later user message exists (page refresh)
  if (submitted || isAnswered) {
    const selectedOptions = answerOptions.filter((o) => selectedIds.has(o.id));
    return (
      <div className="my-3 border rounded-lg bg-card px-4 py-3 flex items-start gap-3">
        <div className="p-1.5 rounded-md bg-primary/10 shrink-0 mt-0.5">
          <CheckIcon className="h-3.5 w-3.5 text-primary" />
        </div>
        <div className="min-w-0">
          <div className="text-xs text-muted-foreground mb-1.5">{question}</div>
          {(() => {
            const answers = selectedOptions.length > 0
              ? selectedOptions.map((o) => o.text)
              : answeredText
                ? answeredText.split(", ").map((t) => t.trim()).filter(Boolean)
                : [];
            return answers.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {answers.map((text) => (
                  <span
                    key={text}
                    className="inline-flex items-center px-2 py-0.5 rounded text-xs bg-primary/10 text-primary font-medium"
                  >
                    {text}
                  </span>
                ))}
              </div>
            ) : (
              <div className="text-xs text-muted-foreground italic">Answered</div>
            );
          })()}
        </div>
      </div>
    );
  }

  return (
    <div className="my-3 border rounded-lg overflow-hidden bg-card">
      <div className="p-4 border-b bg-muted/30">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-md bg-primary/10">
            <ListChecks className="h-4 w-4 text-primary" />
          </div>
          <div className="font-medium text-sm">{question}</div>
        </div>
      </div>
      <div className="p-3 flex flex-col gap-2">
        {answerOptions.map((option) => (
          <label
            key={option.id}
            className={cn(
              "flex items-center gap-3 px-3 py-2.5 rounded-md border cursor-pointer transition-colors select-none",
              selectedIds.has(option.id)
                ? "border-primary/50 bg-primary/5"
                : "border-border hover:bg-muted/40 hover:border-primary/30",
              disabled && "opacity-50 cursor-not-allowed",
            )}
          >
            <Checkbox
              checked={selectedIds.has(option.id)}
              onCheckedChange={() => toggle(option.id)}
              disabled={disabled}
              className="shrink-0"
            />
            <span className="text-sm">{option.text}</span>
          </label>
        ))}
      </div>
      <div className="px-3 pb-3">
        <Button
          size="sm"
          onClick={handleSubmit}
          disabled={selectedIds.size === 0 || disabled}
          className="w-full">
          Confirm selection
        </Button>
      </div>
    </div>
  );
};

const ImageGenerationResult = ({
  url,
  prompt,
  revisedPrompt,
  model,
}: {
  url: string;
  prompt?: string;
  revisedPrompt?: string;
  model?: string;
}) => {
  return (
    <div className="my-3 border rounded-lg overflow-hidden bg-card">
      <a href={url} target="_blank" rel="noopener noreferrer" className="block">
        <img
          src={url}
          alt={prompt ?? "Generated image"}
          className="w-full max-w-[640px] h-auto block"
        />
      </a>
      {(prompt || revisedPrompt || model) && (
        <div className="p-3 space-y-1.5 text-xs text-muted-foreground border-t bg-muted/20">
          {model && (
            <div className="flex items-center gap-1.5">
              <span className="font-medium text-foreground">Model:</span>
              <span>{model}</span>
            </div>
          )}
          {prompt && (
            <div>
              <span className="font-medium text-foreground">Prompt:</span>{" "}
              <span>{prompt}</span>
            </div>
          )}
          {revisedPrompt && revisedPrompt !== prompt && (
            <div>
              <span className="font-medium text-foreground">Revised prompt:</span>{" "}
              <span>{revisedPrompt}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

