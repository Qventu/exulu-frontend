"use client";

import { useMutation, useQuery } from "@apollo/client";
import * as React from "react";

import { UserContext } from "@/app/(application)/authenticated";
import { sharedArtifactsApi, type ArtifactOverviewItem } from "@/lib/api/shared-artifacts";

import { fromLegacyRow, fromOverview, type ArtifactListItem, type SharedArtifactRow } from "./items";
import {
  GET_SHARED_ARTIFACTS,
  GET_USER_FAVOURITE_ARTIFACTS,
  UPDATE_USER_FAVOURITE_ARTIFACTS,
} from "./queries";

export type { ArtifactListItem, SharedArtifactRow } from "./items";

const LIST_LIMIT = 500;

type OverviewState =
  | { status: "loading" }
  | { status: "ready"; rows: ArtifactOverviewItem[] }
  /** This backend has no /overview route: the GraphQL list answers instead. */
  | { status: "legacy" }
  | { status: "error"; error: Error };

/**
 * Every shared artifact the viewer may read, newest first; expired and
 * archived ones are kept and marked (the view decides what to show).
 *
 * The list comes from GET /shared-artifacts/overview. A backend older than
 * the artifact library answers 404 there; the hook then reads the GraphQL
 * list it used before and reports `legacy: true`, so the page can hide what
 * that backend cannot do (versions, archive, usage, library fields) instead
 * of showing controls that fail.
 */
export function useSharedArtifacts() {
  const { user } = React.useContext(UserContext);
  const userId: number | undefined = typeof user?.id === "number" ? user.id : undefined;
  const superAdmin = user?.super_admin === true;
  const [overview, setOverview] = React.useState<OverviewState>({ status: "loading" });
  const legacy = overview.status === "legacy";

  const loadOverview = React.useCallback(async () => {
    try {
      const result = await sharedArtifactsApi.overview();
      setOverview(result === null ? { status: "legacy" } : { status: "ready", rows: result.items });
    } catch (err) {
      setOverview({ status: "error", error: err instanceof Error ? err : new Error(String(err)) });
    }
  }, []);

  React.useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const fallback = useQuery(GET_SHARED_ARTIFACTS, {
    fetchPolicy: "cache-and-network",
    variables: { limit: LIST_LIMIT },
    skip: !legacy,
  });
  const fallbackRefetch = fallback.refetch;

  const items = React.useMemo<ArtifactListItem[]>(() => {
    const now = new Date();
    const viewer = { userId, superAdmin };
    if (overview.status === "ready") return overview.rows.map((row) => fromOverview(row, viewer, now));
    if (overview.status === "legacy") {
      const rows: SharedArtifactRow[] = fallback.data?.shared_artifactsPagination?.items ?? [];
      return rows.map((row) => fromLegacyRow(row, viewer, now));
    }
    return [];
  }, [overview, fallback.data, userId, superAdmin]);

  /** Reload without blanking the list: the rows stay until the new ones are in. */
  const refetch = React.useCallback(async () => {
    if (legacy) await fallbackRefetch();
    else await loadOverview();
  }, [legacy, fallbackRefetch, loadOverview]);

  const loading = overview.status === "loading" || (legacy && fallback.loading && !fallback.data);
  const error: Error | undefined = overview.status === "error" ? overview.error : legacy ? fallback.error : undefined;
  return { items, loading, error, refetch, legacy };
}

// A module-level store, as the projects favourites keep: every mount of the
// hook sees the same array, an optimistic toggle is never clobbered by a
// slower response, and a failed write reverts only the one name it toggled.
let favoriteStore: string[] | undefined;
const listeners = new Set<() => void>();
let togglesInFlight = 0;

function readStore(): string[] | undefined {
  return favoriteStore;
}
function writeStore(next: string[]): void {
  favoriteStore = next;
  for (const l of listeners) l();
}
function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useFavoriteArtifacts() {
  const { user } = React.useContext(UserContext);
  const userId: number | undefined = typeof user?.id === "number" ? user.id : undefined;
  const seed: string[] | undefined = Array.isArray(user?.favourite_artifacts) ? user.favourite_artifacts : undefined;
  const storeIds = React.useSyncExternalStore(subscribe, readStore, readStore);
  const favoriteNames = React.useMemo(() => storeIds ?? seed ?? [], [storeIds, seed]);

  useQuery(GET_USER_FAVOURITE_ARTIFACTS, {
    fetchPolicy: "network-only",
    variables: { id: userId },
    skip: !userId,
    onCompleted: (result) => {
      const server = result?.userById?.favourite_artifacts;
      if (Array.isArray(server) && togglesInFlight === 0) writeStore(server.filter((n: unknown): n is string => typeof n === "string"));
    },
  });

  const [update] = useMutation(UPDATE_USER_FAVOURITE_ARTIFACTS);

  const toggle = React.useCallback(
    async (name: string) => {
      if (!userId) return;
      const base = readStore() ?? seed ?? [];
      const removing = base.includes(name);
      const next = removing ? base.filter((n) => n !== name) : [...base, name];
      writeStore(next);
      togglesInFlight++;
      try {
        const { data: result } = await update({ variables: { id: userId, favourite_artifacts: next } });
        const confirmed = result?.usersUpdateOne?.item?.favourite_artifacts;
        if (Array.isArray(confirmed) && togglesInFlight === 1) writeStore(confirmed);
      } catch {
        const current = readStore() ?? [];
        writeStore(removing ? (current.includes(name) ? current : [...current, name]) : current.filter((n) => n !== name));
      } finally {
        togglesInFlight--;
      }
    },
    [userId, seed, update],
  );

  /**
   * After a rename or a delete: the favourite follows the new name, or goes
   * away. A no-op when the name was never starred.
   */
  const replaceFavorite = React.useCallback(
    async (name: string, next: string | null) => {
      if (!userId) return;
      const base = readStore() ?? seed ?? [];
      if (!base.includes(name)) return;
      const rest = base.filter((n) => n !== name);
      const updated = next && !rest.includes(next) ? [...rest, next] : rest;
      writeStore(updated);
      togglesInFlight++;
      try {
        await update({ variables: { id: userId, favourite_artifacts: updated } });
      } catch {
        writeStore(base);
      } finally {
        togglesInFlight--;
      }
    },
    [userId, seed, update],
  );

  const isFavorite = React.useCallback((name: string) => favoriteNames.includes(name), [favoriteNames]);
  return { favoriteNames, isFavorite, toggle, replaceFavorite, canFavorite: !!userId };
}
