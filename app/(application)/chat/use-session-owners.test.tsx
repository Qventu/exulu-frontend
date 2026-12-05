// @vitest-environment jsdom
/**
 * The owner names of a chat list come from ONE request for the whole list,
 * and only when there is something to ask and the viewer may ask it.
 */
import { MockedProvider } from "@apollo/client/testing";
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import * as React from "react";
import { afterEach, describe, expect, it } from "vitest";

import { UserContext } from "@/app/(application)/authenticated";

import { GET_SESSION_OWNERS } from "./queries";
import { useSessionOwners } from "./use-session-owners";

afterEach(cleanup);

/** `calls` records the variables of every owner request. */
function ownersMock(users: Record<string, unknown>[]) {
  const calls: Record<string, unknown>[] = [];
  const mock = {
    request: { query: GET_SESSION_OWNERS },
    variableMatcher: () => true,
    maxUsageCount: Number.POSITIVE_INFINITY,
    result: (vars: Record<string, unknown>) => {
      calls.push(vars);
      return {
        data: {
          userByIds: users.map((user) => ({
            __typename: "user",
            name: null,
            firstname: null,
            lastname: null,
            email: null,
            ...user,
          })),
        },
      };
    },
  };
  return { mock, calls };
}

const run = (
  user: Record<string, unknown> | null,
  sessions: { created_by?: string | number | null }[],
  mocks: unknown[],
) =>
  renderHook(() => useSessionOwners(sessions), {
    wrapper: ({ children }: { children: React.ReactNode }) => (
      <UserContext.Provider value={{ user }}>
        <MockedProvider mocks={mocks as never}>{children}</MockedProvider>
      </UserContext.Provider>
    ),
  });

const flush = () => new Promise((resolve) => setTimeout(resolve, 20));

describe("useSessionOwners", () => {
  it("resolves every foreign owner of the list with one request", async () => {
    const owners = ownersMock([
      { id: 8, name: "Alex Example" },
      { id: 9, email: "sam@example.com" },
    ]);
    const { result } = run(
      { id: 7, super_admin: true },
      [{ created_by: 7 }, { created_by: 9 }, { created_by: 8 }, { created_by: "9" }],
      [owners.mock],
    );

    await waitFor(() =>
      expect(result.current).toEqual({ "8": "Alex Example", "9": "sam@example.com" }),
    );
    expect(owners.calls).toEqual([{ ids: ["8", "9"] }]);
  });

  it("asks nothing when every chat is the viewer's own", async () => {
    const owners = ownersMock([]);
    const { result } = run({ id: 7, super_admin: true }, [{ created_by: 7 }], [owners.mock]);

    await flush();
    expect(owners.calls).toHaveLength(0);
    expect(result.current).toEqual({});
  });

  it("asks nothing for a viewer who may not read user records", async () => {
    const owners = ownersMock([{ id: 8, name: "Alex Example" }]);
    const { result } = run({ id: 7, role: { users: null } }, [{ created_by: 8 }], [owners.mock]);

    await flush();
    expect(owners.calls).toHaveLength(0);
    expect(result.current).toEqual({});
  });
});
