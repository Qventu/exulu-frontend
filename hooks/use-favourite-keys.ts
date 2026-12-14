"use client";

import { gql, useApolloClient, type DocumentNode } from "@apollo/client";
import * as React from "react";
import { UserContext } from "@/app/(application)/authenticated";
import { viewerFavourites } from "@/lib/favourite-store";

// The three consumers share one in-flight request. Reading personal stars
// should not require permission to administer users.
const WORKSPACE_FAVOURITES = gql`
  query MyWorkspaceFavourites {
    myWorkspaceFavourites
  }
`;

export function useFavouriteKeys(
  field: "favourite_projects" | "favourite_agents" | "favourite_artifacts",
  write: DocumentNode,
) {
  const user = React.useContext(UserContext)?.user;
  const id = user?.id;
  const client = useApolloClient();
  const store = React.useMemo(
    () => viewerFavourites(user ?? {}, field, user?.[field]),
    [user, field],
  );
  const keys = React.useSyncExternalStore(store.subscribe, store.read, store.read);
  const [status, setStatus] = React.useState<"loading" | "ready" | "error">("loading");
  const [retry, refresh] = React.useReducer((n) => n + 1, 0);
  React.useEffect(() => {
    if (!id) return;
    let live = true;
    setStatus("loading");
    store
      .refresh(async () => {
        const { data } = await client.query({
          query: WORKSPACE_FAVOURITES,
          fetchPolicy: "no-cache",
        });
        return data?.myWorkspaceFavourites?.[field];
      })
      .then(
        () => live && setStatus("ready"),
        () => live && setStatus("error"),
      );
    return () => {
      live = false;
    };
  }, [store, client, id, field, retry]);
  const persist = React.useCallback(
    async (next: string[]) => {
      const { data } = await client.mutate({ mutation: write, variables: { id, [field]: next } });
      const saved = data?.usersUpdateOne?.item?.[field];
      if (!Array.isArray(saved)) throw Error("Favourites were not saved");
      return saved;
    },
    [client, id, field, write],
  );
  const set = React.useCallback(
    (key: string, wanted: boolean, position?: number) =>
      id ? store.set(key, wanted, persist, position) : Promise.resolve(),
    [id, store, persist],
  );
  const toggle = React.useCallback(
    (key: string) => set(key, !store.read().includes(key)),
    [store, set],
  );
  const replace = React.useCallback(
    (key: string, next: string | null) =>
      id ? store.replace(key, next, persist) : Promise.resolve(),
    [id, store, persist],
  );
  return {
    keys,
    set,
    toggle,
    replace,
    enabled: !!id,
    loading: !!id && status === "loading",
    error: status === "error",
    refresh,
  };
}
