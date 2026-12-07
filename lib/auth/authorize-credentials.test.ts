import { describe, expect, test, vi } from "vitest";
import { authorizeCredentials } from "./authorize-credentials";
import type { HostRoutingConfig } from "@/lib/host-routing";

const config: HostRoutingConfig = {
  publicHost: null,
  internalHost: "imp.intern",
  redirectHosts: [],
  companionHost: "cockpit.example.com",
};
const ext = { id: 7, email: "a@p.de", type: "external", role_name: "external", super_admin: false, emailVerified: "2026-12-01", password: "pw" };
const staff = { id: 1, email: "s@m.de", type: "user", role_name: "default", super_admin: false, emailVerified: "2026-01-01", password: "pw" };
const onCompanion = { host: "cockpit.example.com" };
const onIntern = { host: "imp.intern" };

function setup(rows: any[]) {
  const query = vi.fn(async (sql: string, _params?: unknown[]) => (sql.startsWith("SELECT") ? { rows } : { rows: [] }));
  const run = (headers: Record<string, string | undefined>, password = "pw") =>
    authorizeCredentials({ email: "x@y.de", password }, headers, {
      query,
      compare: async (a, b) => a === b,
      config,
      now: () => new Date("2026-12-02T00:00:00Z"),
    });
  return { query, run };
}
const run = (rows: any[], headers: Record<string, string | undefined>) => setup(rows).run(headers);

describe("authorizeCredentials", () => {
  test("companion: external account with the right password signs in", async () =>
    expect(await run([ext], onCompanion)).toMatchObject({ id: 7 }));
  test("companion: internal account with the right password is refused", async () =>
    expect(await run([staff], onCompanion)).toBeNull());
  test("companion: super admin with role external is refused", async () =>
    expect(await run([{ ...ext, super_admin: true }], onCompanion)).toBeNull());
  test("companion: type external with another role is refused", async () =>
    expect(await run([{ ...ext, role_name: "default" }], onCompanion)).toBeNull());
  test("companion: refused via forwarded host as well", async () =>
    expect(await run([staff], { host: "imp.intern", "x-forwarded-host": "cockpit.example.com" })).toBeNull());
  test("companion: an email shared by an external and an internal row is refused", async () =>
    expect(await run([ext, { ...staff, email: "A@p.de" }], onCompanion)).toBeNull());
  test("companion: unverified external is refused", async () =>
    expect(await run([{ ...ext, emailVerified: null }], onCompanion)).toBeNull());
  test("companion: wrong password is refused", async () => {
    const { run } = setup([ext]);
    expect(await run(onCompanion, "nope")).toBeNull();
  });
  test("internal host: behaviour unchanged", async () => {
    expect(await run([staff], onIntern)).toMatchObject({ id: 1 });
    expect(await run([ext], onIntern)).toMatchObject({ id: 7 });
  });
  test("no headers: behaves as internal", async () => {
    expect(await authorizeCredentials({ email: "s@m.de", password: "pw" }, undefined, {
      query: async () => ({ rows: [staff] }), compare: async (a, b) => a === b, config,
    })).toMatchObject({ id: 1 });
  });
  describe("companion: a refusal costs one bcrypt compare, like a real attempt", () => {
    const attempt = async (rows: any[], headers: Record<string, string | undefined>) => {
      const compare = vi.fn(async (_plain: string, _hash: string) => false);
      const result = await authorizeCredentials({ email: "x@y.de", password: "pw" }, headers, {
        query: async () => ({ rows }),
        compare,
        config,
      });
      return { result, compare };
    };
    const cases: [string, any[]][] = [
      ["not an external account", [staff]],
      ["email shared with an internal row", [ext, { ...staff, email: "A@p.de" }]],
      ["unknown email", []],
      ["unverified external", [{ ...ext, emailVerified: null }]],
    ];
    test.each(cases)("%s: one dummy compare, result null", async (_name, rows) => {
      const { result, compare } = await attempt(rows, onCompanion);
      expect(result).toBeNull();
      expect(compare).toHaveBeenCalledTimes(1);
      expect(compare.mock.calls[0]![1]).toMatch(/^\$2[aby]\$12\$/);
    });
    test("wrong password on an external account: still exactly one compare", async () => {
      const { result, compare } = await attempt([ext], onCompanion);
      expect(result).toBeNull();
      expect(compare).toHaveBeenCalledTimes(1);
    });
    test("internal host: refusals run no extra compare", async () => {
      const { result, compare } = await attempt([], onIntern);
      expect(result).toBeNull();
      expect(compare).not.toHaveBeenCalled();
    });
  });
  test("internal host: unverified external still skipped", async () =>
    expect(await run([{ ...ext, emailVerified: null }], onIntern)).toBeNull());
  test("missing email or password, or no rows", async () => {
    const deps = { query: async () => ({ rows: [] }), compare: async () => true, config };
    expect(await authorizeCredentials({ password: "pw" }, onIntern, deps)).toBeNull();
    expect(await authorizeCredentials({ email: "a@b.de" }, onIntern, deps)).toBeNull();
    expect(await authorizeCredentials({ email: "a@b.de", password: "pw" }, onIntern, deps)).toBeNull();
  });
  test("last_used is written only on success", async () => {
    const ok = setup([ext]);
    await ok.run(onCompanion);
    const updates = ok.query.mock.calls.filter((c) => String(c[0]).startsWith("UPDATE"));
    expect(updates).toHaveLength(1);
    expect(updates[0]![1]).toEqual([new Date("2026-12-02T00:00:00Z"), "a@p.de"]);

    const refused = setup([staff]);
    await refused.run(onCompanion);
    await refused.run(onIntern, "wrong");
    expect(refused.query.mock.calls.some((c) => String(c[0]).startsWith("UPDATE"))).toBe(false);
  });
});
