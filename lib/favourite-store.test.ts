import { describe, expect, it } from "vitest";
import { createFavouriteStore, viewerFavourites } from "./favourite-store";

describe("saved work", () => {
  it("rebases overlapping writes after a failure and ignores a stale read", async () => {
    const store = createFavouriteStore(["old"]);
    const stale = store.refresh(async () => ["stale"]);
    const first = store.set("a", true, async () => {
      throw Error("offline");
    });
    const second = store.set("b", true, async (keys) => {
      expect(keys).toEqual(["old", "b"]);
      return keys;
    });
    expect(store.read()).toEqual(["old", "a", "b"]);
    await expect(first).rejects.toThrow("offline");
    await Promise.all([stale, second]);
    expect(store.read()).toEqual(["old", "b"]);
  });
  it("keeps rename order, undo position and account isolation", async () => {
    const first = { id: 1 };
    const store = viewerFavourites(first, "artifacts", ["a", "b"]);
    const save = async (keys: string[]) => keys;
    await store.replace("a", "c", save);
    expect(store.read()).toEqual(["c", "b"]);
    await Promise.all([store.set("c", false, save), store.set("c", true, save, 0)]);
    expect(viewerFavourites(first, "artifacts", []).read()).toEqual(["c", "b"]);
    expect(viewerFavourites({ id: 1 }, "artifacts", []).read()).toEqual([]);
  });
});
