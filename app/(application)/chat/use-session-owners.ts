"use client";

/**
 * useSessionOwners — used by useChatSessions (hooks.ts): the names behind the foreign sessions of a chat list, in
 * ONE request for the whole list (never one per row). Nothing is asked when
 * the list holds only the viewer's own chats, or when the viewer may not read
 * user records; rows then say only that the chat is shared.
 */

import { useQuery } from "@apollo/client";
import * as React from "react";

import { UserContext } from "@/app/(application)/authenticated";
import {
  canReadUserNames,
  foreignOwnerIds,
  ownerNamesById,
  type SessionOwner,
} from "@/lib/session-owner";

import { GET_SESSION_OWNERS } from "./queries";

/** Owner id (as string) → display name. */
export type SessionOwnerNames = Record<string, string>;

export function useSessionOwners(
  sessions: Array<{ created_by?: string | number | null }>,
): SessionOwnerNames {
  const { user } = React.useContext(UserContext) ?? {};
  const ids = foreignOwnerIds(sessions, user?.id);
  const { data, previousData } = useQuery<{ userByIds?: SessionOwner[] | null }>(
    GET_SESSION_OWNERS,
    {
      variables: { ids },
      skip: ids.length === 0 || !canReadUserNames(user),
      // A refused or failed lookup costs the name, never the list.
      errorPolicy: "ignore",
    },
  );
  const owners = (data ?? previousData)?.userByIds;
  return React.useMemo(() => ownerNamesById(owners), [owners]);
}
