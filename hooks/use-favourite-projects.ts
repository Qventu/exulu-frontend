"use client";

import { useQuery } from "@apollo/client";
import {
  GET_PROJECTS_BY_IDS,
  UPDATE_USER_FAVOURITE_PROJECTS,
} from "@/app/(application)/projects/queries";
import { useFavouriteKeys } from "@/hooks/use-favourite-keys";
import type { Project } from "@/types/models/project";

export function useFavoriteProjects() {
  const stars = useFavouriteKeys("favourite_projects", UPDATE_USER_FAVOURITE_PROJECTS);
  const favoriteIds = stars.keys;
  const query = useQuery(GET_PROJECTS_BY_IDS, {
    fetchPolicy: "no-cache",
    variables: { ids: favoriteIds },
    skip: !stars.enabled || !favoriteIds.length,
  });
  const rows: (Project & { image?: string | null })[] = query.data?.projectByIds ?? [];
  const byId = new Map(rows.map((row) => [row.id, row]));
  const favorites = favoriteIds.flatMap((id) => byId.get(id) ?? []);
  return {
    favoriteIds,
    favorites,
    loading: stars.loading || query.loading,
    toggleFavorite: stars.toggle,
    setFavourite: stars.set,
    error: stars.error || !!query.error,
    retry: () => {
      stars.refresh();
      if (query.error) void query.refetch().catch(() => {});
    },
  };
}
