"use client";

import { useQuery } from "@apollo/client";
import { useFavouriteKeys } from "@/hooks/use-favourite-keys";
import { resolveFavouriteAgents } from "@/lib/agents/favourites";
import {
  GET_FAVOURITE_AGENTS_BY_IDS,
  UPDATE_USER_FAVOURITE_AGENTS,
} from "@/lib/graphql/operations/favourite-agents";

export function useFavouriteAgents() {
  const stars = useFavouriteKeys("favourite_agents", UPDATE_USER_FAVOURITE_AGENTS);
  const favouriteIds = stars.keys;
  const query = useQuery(GET_FAVOURITE_AGENTS_BY_IDS, {
    fetchPolicy: "no-cache",
    variables: { ids: favouriteIds },
    skip: !stars.enabled || !favouriteIds.length,
  });
  const favourites = resolveFavouriteAgents(favouriteIds, query.data?.agentByIds ?? [], []);
  return {
    favouriteIds,
    favourites,
    loading: stars.loading || query.loading,
    toggleFavourite: stars.toggle,
    setFavourite: stars.set,
    canFavorite: stars.enabled,
    error: stars.error || !!query.error,
    retry: () => {
      stars.refresh();
      if (query.error) void query.refetch().catch(() => {});
    },
  };
}
