/**
 * Which tool calls are streaming right now: those in the last message, when
 * it is the assistant's and the chat is submitting or streaming. The Sidekick
 * op card uses it to tell a run that is still being followed from one whose
 * stream stopped (Stop pressed, network gone, session reloaded).
 *
 * Provided by message-column.tsx through context rather than a prop: the
 * renderer's tool-part signature is frozen, and MessageItem is memoized on a
 * compared prop list that a new prop would silently miss. A context change
 * reaches its consumers through any memo.
 */
import * as React from "react";

const NONE: ReadonlySet<string> = new Set();

type Part = { type?: unknown; toolCallId?: unknown };
type Msg = { role?: unknown; parts?: unknown };

/** The tool call ids of the streaming assistant message, joined (a stable memo key). */
export function liveToolCallKey(messages: readonly Msg[] | null | undefined, status: string | undefined): string {
  if (status !== "submitted" && status !== "streaming") return "";
  const last = messages?.[messages.length - 1];
  if (!last || last.role !== "assistant" || !Array.isArray(last.parts)) return "";
  return (last.parts as Part[])
    .filter((p) => typeof p?.type === "string" && p.type.startsWith("tool-") && typeof p.toolCallId === "string" && p.toolCallId)
    .map((p) => p.toolCallId as string)
    .join("\n");
}

export const liveToolCallSet = (key: string): ReadonlySet<string> => (key ? new Set(key.split("\n")) : NONE);

export const LiveToolCallsContext = React.createContext<ReadonlySet<string>>(NONE);
