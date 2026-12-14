"use client";

import { useQuery } from "@apollo/client";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { useFavouriteKeys } from "@/hooks/use-favourite-keys";
import * as React from "react";

import { UserContext } from "@/app/(application)/authenticated";
import { sharedArtifactsApi, type ArtifactOverviewItem } from "@/lib/api/shared-artifacts";

import {
  fromLegacyRow,
  fromOverview,
  type ArtifactListItem,
  type SharedArtifactRow,
} from "@/app/(application)/artifacts/items";
import {
  GET_SHARED_ARTIFACTS,
  UPDATE_USER_FAVOURITE_ARTIFACTS,
} from "@/app/(application)/artifacts/queries";

export type { ArtifactListItem, SharedArtifactRow } from "@/app/(application)/artifacts/items";

const LIST_LIMIT = 500;
const LOADING = { status: "loading" } as const;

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
export function useSharedArtifacts(enabled = true) {
  const user = React.useContext(UserContext)?.user;
  const userId: number | undefined = typeof user?.id === "number" ? user.id : undefined;
  const superAdmin = user?.super_admin === true;
  const [result, setResult] = React.useState<{ viewer: unknown; state: OverviewState }>();
  const request = React.useRef(0);
  const overview: OverviewState =
    enabled && result?.viewer === user && result ? result.state : LOADING;
  const legacy = overview.status === "legacy";

  const loadOverview = React.useCallback(async () => {
    if (!enabled) return;
    const generation = ++request.current;
    const setOverview = (state: OverviewState) => {
      if (generation === request.current) setResult({ viewer: user, state });
    };
    try {
      const result = await sharedArtifactsApi.overview();
      setOverview(result === null ? { status: "legacy" } : { status: "ready", rows: result.items });
    } catch (err) {
      setOverview({ status: "error", error: err instanceof Error ? err : new Error(String(err)) });
    }
  }, [enabled, user]);

  React.useEffect(() => {
    if (!enabled) {
      request.current++;
      setResult(undefined);
      return;
    }
    void loadOverview();
  }, [enabled, loadOverview]);

  const fallback = useQuery(GET_SHARED_ARTIFACTS, {
    fetchPolicy: "no-cache",
    variables: { limit: LIST_LIMIT },
    skip: !legacy,
  });
  const fallbackRefetch = fallback.refetch;

  const items = React.useMemo<ArtifactListItem[]>(() => {
    const now = new Date();
    const viewer = { userId, superAdmin };
    if (overview.status === "ready")
      return overview.rows.map((row) => fromOverview(row, viewer, now));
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
  const error: Error | undefined =
    overview.status === "error" ? overview.error : legacy ? fallback.error : undefined;
  return { items, loading: enabled && loading, error, refetch, legacy };
}

export { orderFavouriteArtifacts } from "@/app/(application)/artifacts/favourites";

export function useFavoriteArtifacts() {
  const t = useTranslations("home.saved");
  const stars = useFavouriteKeys("favourite_artifacts", UPDATE_USER_FAVOURITE_ARTIFACTS);
  const { keys: favoriteNames, toggle: toggleStar, replace } = stars;
  const isFavorite = React.useCallback(
    (name: string) => favoriteNames.includes(name),
    [favoriteNames],
  );
  const toggle = React.useCallback(
    (name: string) =>
      toggleStar(name).catch(() => {
        toast.error(t("error"));
      }),
    [toggleStar, t],
  );
  const replaceFavorite = React.useCallback(
    (name: string, next: string | null) =>
      replace(name, next).catch(() => {
        toast.error(t("error"));
      }),
    [replace, t],
  );
  return {
    favoriteNames,
    isFavorite,
    toggle,
    replaceFavorite,
    canFavorite: stars.enabled,
    setFavourite: stars.set,
    error: stars.error,
    retry: stars.refresh,
    loading: stars.loading,
  };
}
