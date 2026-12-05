import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ update: vi.fn(), deleteByName: vi.fn() }));
vi.mock("@/lib/api/shared-artifacts", () => ({ sharedArtifactsApi: api }));

import { BULK_CONCURRENCY, runBulk, withoutTags, withTags } from "./bulk";
import { addTags, applySharing, bulkSharingPayload, deleteArtifacts, moveToCollection, removeTags, setArchived } from "./bulk-ops";
import { testItem } from "./test-item";

/**
 * Bulk changes: only what the viewer may manage is sent, a few at a time,
 * and one failure neither stops the run nor goes uncounted.
 */

const item = (name: string, overrides: Parameters<typeof testItem>[2] = {}) => testItem(name, `${name}.pdf`, overrides);

describe("runBulk", () => {
  it("counts changed, failed and skipped separately when some requests fail", async () => {
    const items = [item("a"), item("b"), item("c"), item("theirs", { canManage: false }), item("d")];
    const work = vi.fn(async (row: { name: string }) => {
      if (row.name === "b") throw new Error("name taken");
      if (row.name === "d") throw "plain string";
    });
    const result = await runBulk(items, work);
    expect(result).toEqual({
      selected: 5,
      changed: ["a", "c"],
      failed: [
        { name: "b", message: "name taken" },
        { name: "d", message: "plain string" },
      ],
      skipped: 1,
    });
    // The row the viewer may not manage was never sent.
    expect(work.mock.calls.map(([row]) => row.name).sort()).toEqual(["a", "b", "c", "d"]);
  });

  it("does not count a row that needed no change", async () => {
    const result = await runBulk([item("a"), item("b")], (row) => (row.name === "a" ? false : Promise.resolve()));
    expect(result).toMatchObject({ selected: 2, changed: ["b"], failed: [], skipped: 0 });
  });

  it("never runs more than the limit at once, and still runs everything", async () => {
    let running = 0;
    let peak = 0;
    const items = Array.from({ length: 13 }, (_, i) => item(`n${i}`));
    const result = await runBulk(items, async () => {
      running++;
      peak = Math.max(peak, running);
      await new Promise((resolve) => setTimeout(resolve, 2));
      running--;
    });
    expect(peak).toBe(BULK_CONCURRENCY);
    expect(result.changed).toHaveLength(13);
    // In the order given, whatever order they finished in.
    expect(result.changed).toEqual(items.map((row) => row.name));
  });

  it("resolves for an empty or wholly unmanageable selection", async () => {
    const work = vi.fn();
    expect(await runBulk([], work)).toEqual({ selected: 0, changed: [], failed: [], skipped: 0 });
    expect(await runBulk([item("x", { canManage: false })], work)).toEqual({ selected: 1, changed: [], failed: [], skipped: 1 });
    expect(work).not.toHaveBeenCalled();
  });
});

describe("tag helpers", () => {
  it("adds normalised, without duplicates, keeping the existing order", () => {
    expect(withTags(["pitch", "excel"], [" Excel ", "NEW", ""])).toEqual(["pitch", "excel", "new"]);
  });
  it("removes case-insensitively", () => {
    expect(withoutTags(["pitch", "excel"], ["EXCEL", "absent"])).toEqual(["pitch"]);
  });
});

describe("bulk operations", () => {
  beforeEach(() => {
    api.update.mockReset().mockResolvedValue({});
    api.deleteByName.mockReset().mockResolvedValue(null);
  });

  it("moves only the rows that are not already in the collection", async () => {
    const result = await moveToCollection([item("a", { collection: "Pitch" }), item("b"), item("c", { collection: "Old" })], " Pitch ");
    expect(api.update.mock.calls).toEqual([
      ["b", { collection: "Pitch" }],
      ["c", { collection: "Pitch" }],
    ]);
    expect(result.changed).toEqual(["b", "c"]);
  });

  it("clears the collection with null", async () => {
    await moveToCollection([item("a", { collection: "Pitch" }), item("b")], "");
    expect(api.update.mock.calls).toEqual([["a", { collection: null }]]);
  });

  it("adds tags to what each artifact has and removes them from where they are", async () => {
    await addTags([item("a", { tags: ["pitch"] }), item("b", { tags: ["excel", "pitch"] })], ["Excel"]);
    expect(api.update.mock.calls).toEqual([["a", { tags: ["pitch", "excel"] }]]);
    api.update.mockClear();
    await removeTags([item("a", { tags: ["pitch"] }), item("b", { tags: ["excel", "pitch"] })], ["excel"]);
    expect(api.update.mock.calls).toEqual([["b", { tags: ["pitch"] }]]);
  });

  it("archives and unarchives with the `archived` flag, skipping rows already there", async () => {
    await setArchived([item("a"), item("b", { archived: true })], true);
    expect(api.update.mock.calls).toEqual([["a", { archived: true }]]);
    api.update.mockClear();
    await setArchived([item("a"), item("b", { archived: true })], false);
    expect(api.update.mock.calls).toEqual([["b", { archived: false }]]);
  });

  it("reports a partial failure of a real operation", async () => {
    api.update.mockImplementation(async (name: string) => {
      if (name === "b") throw new Error("more than 10 tags");
      return {};
    });
    const result = await addTags([item("a"), item("b"), item("c", { canManage: false })], ["x"]);
    expect(result).toEqual({ selected: 3, changed: ["a"], failed: [{ name: "b", message: "more than 10 tags" }], skipped: 1 });
  });

  it("never sends expiry or agent slots with bulk sharing", async () => {
    const rbac = { users: [{ id: 7, rights: "read" as const }], roles: [], teams: [] };
    expect(bulkSharingPayload({ authMode: "regular", password: "ignored", rightsMode: "users", rbac })).toEqual({ auth_mode: "regular", rights_mode: "users", rbac, external_access: false });
    expect(bulkSharingPayload({ authMode: "password", password: "s3cret", rightsMode: "users", rbac })).toEqual({ auth_mode: "password", password: "s3cret", external_access: false });
    expect(bulkSharingPayload({ authMode: "public", password: "x", rightsMode: "users", rbac })).toEqual({ auth_mode: "public", external_access: false });
    await applySharing([item("a"), item("b", { canManage: false })], { authMode: "public", password: "", rightsMode: "private", rbac });
    expect(api.update.mock.calls).toEqual([["a", { auth_mode: "public", external_access: false }]]);
  });

  it("deletes only what the viewer may manage", async () => {
    const result = await deleteArtifacts([item("a"), item("theirs", { canManage: false })]);
    expect(api.deleteByName.mock.calls).toEqual([["a"]]);
    expect(result.changed).toEqual(["a"]);
  });
});
