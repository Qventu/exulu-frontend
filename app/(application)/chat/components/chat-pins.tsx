"use client";

import { useMutation, useQuery } from "@apollo/client";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";

import { UserContext } from "@/app/(application)/authenticated";
import { isDemoMode } from "@/lib/demo/flag";
import type { AgentSession } from "@/types/models/agent-session";
import { GET_PINNED_CHATS, SET_CHAT_PINNED } from "../queries";
import { useHistoryRefresh } from "../use-history-refresh";

export interface ChatPins {
  sessions: AgentSession[];
  ids: ReadonlySet<string>;
  saving: boolean;
  toggle: (id: string) => Promise<void>;
}

// Only the signed-in chat layout mounts this provider. The guest and embedded
// rails reuse the rows without inheriting personal workspace actions.
const PinContext = React.createContext<ChatPins | null>(null);
export const useChatPins = () => React.useContext(PinContext);

export function ChatPinsProvider({ agentId, children }: React.PropsWithChildren<{ agentId: string }>) {
  const { user } = React.useContext(UserContext);
  if (!user?.id || isDemoMode()) return <>{children}</>;
  return <ViewerPins key={user.id + "/" + agentId} agentId={agentId}>{children}</ViewerPins>;
}

function ViewerPins({ agentId, children }: React.PropsWithChildren<{ agentId: string }>) {
  const t = useTranslations("chat.history");
  const query = useQuery<{ myPinnedChats: AgentSession[] }>(GET_PINNED_CHATS, {
    variables: { agentId },
    fetchPolicy: "network-only",
  });
  const [save, { loading: saving }] = useMutation<{ setChatPinned: boolean }>(SET_CHAT_PINNED, {
    refetchQueries: [GET_PINNED_CHATS],
    awaitRefetchQueries: true,
  });
  const sessions = query.data?.myPinnedChats;
  useHistoryRefresh(sessions ?? [], query);
  const ids = React.useMemo(() => new Set(sessions?.map((row) => row.id)), [sessions]);

  const toggle = async (id: string) => {
    if (saving) return;
    const pinned = !ids.has(id);
    try {
      const result = await save({ variables: { id, pinned } });
      if (!result.data?.setChatPinned) throw new Error("Chat unavailable");
      toast.success(t(pinned ? "pinSuccess" : "unpinSuccess"));
    } catch {
      toast.error(t("pinFailed"));
    }
  };

  return (
    <PinContext.Provider value={sessions ? { sessions, ids, saving, toggle } : null}>
      {children}
    </PinContext.Provider>
  );
}
