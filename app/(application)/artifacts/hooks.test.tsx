// @vitest-environment jsdom
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * useSharedArtifacts: the list comes from GET /shared-artifacts/overview —
 * and from the GraphQL list it used before when the backend answers 404
 * there, with the library fields empty and `legacy` set so the page hides
 * what that backend cannot do.
 */

const api = vi.hoisted(() => ({ overview: vi.fn() }));
const apollo = vi.hoisted(() => ({ useQuery: vi.fn(), refetch: vi.fn() }));

vi.mock("@/lib/api/shared-artifacts", () => ({ sharedArtifactsApi: api }));
vi.mock("@apollo/client", () => ({
  gql: (strings: TemplateStringsArray) => strings.join(""),
  useQuery: apollo.useQuery,
  useMutation: () => [vi.fn()],
}));
vi.mock("@/app/(application)/authenticated", async () => {
  const react = await import("react");
  return { UserContext: react.createContext({ user: { id: 7, super_admin: false } }) };
});

import { useSharedArtifacts } from "./hooks";

const LEGACY_ROWS = [
  { id: "1", name: "mine", s3key: "user_7/x-_EXULU_report.html", auth_mode: "regular", expires_at: null, content_type: "text/html", rights_mode: "private", created_by: 7, createdAt: "2026-10-01T00:00:00.000Z", updatedAt: "2026-10-02T00:00:00.000Z" },
  { id: "2", name: "theirs", s3key: "user_9/y-_EXULU_deck.pdf", auth_mode: "public", expires_at: "2020-01-01T00:00:00.000Z", content_type: "application/pdf", rights_mode: null, created_by: 9, createdAt: "2026-09-01T00:00:00.000Z", updatedAt: "2026-09-01T00:00:00.000Z" },
];

const OVERVIEW_ROW = {
  id: "1",
  name: "export-template",
  title: "Excel export",
  description: "The sheet the export tool fills",
  tags: ["pitch", "excel"],
  collection: "Vorlagen",
  kind: "template",
  s3key: "user_9/z-_EXULU_matrix.xlsx",
  content_type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  auth_mode: "regular",
  rights_mode: "users",
  expires_at: null,
  archived_at: "2026-11-20T00:00:00.000Z",
  createdAt: "2026-10-01T00:00:00.000Z",
  updatedAt: "2026-11-01T00:00:00.000Z",
  last_opened_at: "2026-11-15T00:00:00.000Z",
  opens_30d: 12,
  owner: { id: 9, name: "Ben Builder" },
  updated_by: { id: 7, name: "Ada Admin" },
  can_manage: true,
  version_count: 3,
  agent_slots: [{ key: "analyse", agentId: "agent-uuid", agentName: "Pitch agent" }],
  used_by: [{ type: "tool", id: "mv_pitch_export", name: "Excel export", at: "2026-11-10T00:00:00.000Z" }],
};

describe("useSharedArtifacts", () => {
  beforeEach(() => {
    api.overview.mockReset();
    apollo.refetch.mockReset().mockResolvedValue({});
    apollo.useQuery.mockReset().mockImplementation((_query: unknown, options: { skip?: boolean }) =>
      options.skip
        ? { data: undefined, loading: false, error: undefined, refetch: apollo.refetch }
        : { data: { shared_artifactsPagination: { items: LEGACY_ROWS } }, loading: false, error: undefined, refetch: apollo.refetch },
    );
  });
  afterEach(cleanup);

  const listQueryOptions = () => apollo.useQuery.mock.calls.filter(([query]) => String(query).includes("GetSharedArtifacts")).map(([, options]) => options);

  it("maps the overview, and never runs the GraphQL list", async () => {
    api.overview.mockResolvedValue({ items: [OVERVIEW_ROW] });
    const { result } = renderHook(() => useSharedArtifacts());
    expect(result.current.loading).toBe(true);
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.legacy).toBe(false);
    expect(result.current.error).toBeUndefined();
    const [item] = result.current.items;
    expect(item).toMatchObject({
      name: "export-template",
      title: "Excel export",
      displayTitle: "Excel export",
      description: "The sheet the export tool fills",
      tags: ["pitch", "excel"],
      collection: "Vorlagen",
      filename: "matrix.xlsx",
      type: { kind: "template", fileKind: "sheet", labelKey: "typeTemplate", inline: false },
      mine: false, // the owner is someone else …
      canManage: true, // … but the backend says the viewer may manage (super admin)
      owner: { id: 9, name: "Ben Builder" },
      updatedBy: { id: 7, name: "Ada Admin" },
      updatedByMe: true,
      archived: true,
      lastOpenedAt: "2026-11-15T00:00:00.000Z",
      opens30d: 12,
      versionCount: 3,
      agentSlots: [{ key: "analyse", agentName: "Pitch agent" }],
      usedBy: [{ id: "mv_pitch_export", name: "Excel export", at: "2026-11-10T00:00:00.000Z" }],
      href: "/artifacts/open/export-template",
      shareUrl: "/artifacts/export-template",
    });
    // Agent ids stay out of the list items.
    expect(JSON.stringify(item)).not.toContain("agent-uuid");
    expect(listQueryOptions().every((options) => options.skip === true)).toBe(true);
  });

  it("falls back to the GraphQL list when /overview answers 404, with the new fields empty", async () => {
    api.overview.mockResolvedValue(null); // the API module's reading of a 404
    const { result } = renderHook(() => useSharedArtifacts());
    await waitFor(() => expect(result.current.legacy).toBe(true));

    expect(result.current.loading).toBe(false);
    expect(result.current.error).toBeUndefined();
    expect(listQueryOptions().at(-1)).toMatchObject({ skip: false, variables: { limit: 500 } });
    expect(result.current.items.map((item) => item.name)).toEqual(["mine", "theirs"]);
    const [mine, theirs] = result.current.items;
    expect(mine).toMatchObject({
      displayTitle: "mine",
      title: null,
      description: null,
      tags: [],
      collection: null,
      type: { kind: "app" },
      mine: true,
      canManage: true,
      owner: { id: 7, name: null },
      updatedBy: null,
      archived: false,
      lastOpenedAt: null,
      opens30d: null, // unknown, not zero: no "never opened" claims
      versionCount: 0,
      agentSlots: [],
      usedBy: [],
    });
    expect(theirs).toMatchObject({ mine: false, canManage: false, expired: true, type: { kind: "pdf" } });
  });

  it("refetches through whichever source is in use", async () => {
    api.overview.mockResolvedValue({ items: [OVERVIEW_ROW] });
    const first = renderHook(() => useSharedArtifacts());
    await waitFor(() => expect(first.result.current.loading).toBe(false));
    api.overview.mockResolvedValue({ items: [] });
    await first.result.current.refetch();
    await waitFor(() => expect(first.result.current.items).toEqual([]));
    expect(api.overview).toHaveBeenCalledTimes(2);
    expect(apollo.refetch).not.toHaveBeenCalled();
    first.unmount();

    api.overview.mockReset().mockResolvedValue(null);
    const second = renderHook(() => useSharedArtifacts());
    await waitFor(() => expect(second.result.current.legacy).toBe(true));
    await second.result.current.refetch();
    expect(apollo.refetch).toHaveBeenCalledTimes(1);
    expect(api.overview).toHaveBeenCalledTimes(1);
  });

  it("reports any other overview failure as an error instead of falling back", async () => {
    api.overview.mockRejectedValue(new Error("database is down"));
    const { result } = renderHook(() => useSharedArtifacts());
    await waitFor(() => expect(result.current.error?.message).toBe("database is down"));
    expect(result.current.legacy).toBe(false);
    expect(result.current.items).toEqual([]);
    expect(listQueryOptions().every((options) => options.skip === true)).toBe(true);
  });
});
