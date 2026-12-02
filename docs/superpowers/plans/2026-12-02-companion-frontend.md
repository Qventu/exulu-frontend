# Companion server, part 2: frontend — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** On `EXULU_COMPANION_HOST` the frontend serves only externally released artifacts and an email/password login for external accounts; inside the IMP a super admin can release a share externally, manage external users, and see whether the companion server is connected.

**Architecture:** A third host class in `lib/host-routing.ts` decides per path; `proxy.ts` asks the backend (`GET /shared-artifacts/:name/external` with the companion key) before letting an artifact path through, and now also sees `/api/*` so that only `/api/auth/*` is reachable on the companion host. NextAuth refuses every action but credentials sign-in there, and the credentials check, the artifact page and its identity/content routes accept only external accounts. The admin UI is three client pieces (share switch, Users → External, Companion server page) over one typed REST module, `lib/api/companion.ts`.

**Tech Stack:** Next.js 16.4 (app router, `proxy.ts` on the Node runtime), React 19, next-auth 4.24 (JWT sessions), next-intl (client side only), shadcn/ui, Apollo Client 3, vitest 4 (+ jsdom / @testing-library/react per file via `// @vitest-environment jsdom`).

**Spec:** `exulu/backend/docs/superpowers/specs/2026-12-01-companion-server-design.md` (§2, §5, §6, §9, §11, §14). Backend contracts as built: `exulu/backend/docs/companion-server.md`, `src/exulu/companion/status-routes.ts`, `src/exulu/shared-artifacts.ts` (backend `develop` at `dd787a64`, Part 1 merged).

**Repo and branch:** `exulu/frontend`, branch `feature/companion-frontend` from `origin/main` at `6c90c145` (the local `main` checkout is 6 commits behind — create the worktree from the remote: `git fetch && git worktree add ../frontend-companion -b feature/companion-frontend origin/main`). No backend task: see "Backend check" below.

## Backend check: can a super admin create a verified external user with a password?

Yes, with the existing `usersCreateOne`, no backend change:

- Only super admins may create users: `exulu/backend/src/graphql/mutations/index.ts:605-607`.
- The password is bcrypt-hashed on create: same file `:628-632`.
- `userInput` contains every users column except `guest_password_hash`, hidden ones included (`src/graphql/schemas/index.ts:183-198`); the columns are `type` (text), `emailVerified` (text), `role` (uuid), `team` (uuid), `password` (`src/postgres/core-schema.ts:436-568`).
- The role `external` is created at DB init (`src/postgres/init-exulu-db.ts:540-549`).
- The frontend `CREATE_USER` (`app/(application)/users/queries.ts:133-157`) already sends `password`, `type`, `emailVerified`; it lacks only `role` and `team` (Task 9).
- Login: `Credentials.authorize` (`app/api/auth/[...nextauth]/options.ts:86-99`) accepts an external row only with `emailVerified` set, so the dialog must set it.

Found on the way, not fixed here (see Open questions): the same backend lines `:629` and `:631` `console.log` the plaintext password before hashing, so every initial password set for an external user lands in the backend log.

## Global Constraints

- Environment, frontend, server only: `EXULU_COMPANION_HOST` (bare hostname, optional `:port`, same value as on the backend), `EXULU_COMPANION_KEY` (same value as on the backend). Never `NEXT_PUBLIC_*`, never in `next.config.js`, never in `/api/config` or any layout config, never in a response body, header or log line. Only `lib/companion/server.ts` reads `EXULU_COMPANION_KEY`. The existing `COMPANION_S3_*` variables (Uppy) are unrelated; say so in one line in the `lib/host-routing.ts` header comment, where the other host variables are documented.
- A deployment that sets `EXULU_COMPANION_HOST` also sets `AUTH_TRUST_HOST=true`, as one with `EXULU_PUBLIC_HOST` does (see the comment in `app/api/auth/[...nextauth]/route.ts:14-20`).
- Header to the backend: `x-exulu-companion: <EXULU_COMPANION_KEY>`.
- Backend routes consumed: `GET /shared-artifacts/:name/external` → `204` released, anything else not released; `GET /companion/status[?refresh=1]` → `{state:"not_configured"} | {state:"unreachable",host,checkedAt} | {state:"no_tunnel",host,version,checkedAt} | {state:"connected",host,version,checkedAt}`; `GET /companion/released` → `{items:[{name, teams:[{id,name,users}]}]}`; `GET /shared-artifacts/:name/settings` now returns `external_access: boolean`; `POST /shared-artifacts` and `PATCH /shared-artifacts/:name` accept `external_access`.
- Backend error texts, shown verbatim (they arrive as `Error.message` from `request()` in `lib/api/client.ts`): `"External release requires a login share."`, `"External release requires the share to be granted to at least one team."`, `"Only a super admin can release an artifact externally."`, `The team "external" holds self-registered guests and cannot be used for external release.`
- PATCH contract: a request that moves a share off `auth_mode: "regular"` (or, for bulk, off `rights_mode: "teams"`) carries `external_access: false` in the same body.
- Companion host class is on when the request's `Host` **or** `X-Forwarded-Host` normalises to `EXULU_COMPANION_HOST` (stricter-only: a forged header can only close paths, never open them). It serves exactly: `/login`; `/api/auth/*` with the actions of Task 3; `/artifacts/<name>`, `/artifacts/<name>/identity`, `/artifacts/<name>/content` where `<name>` is one decoded, non-empty path segment other than `open`, and only after `/external` answered `204`; `PUBLIC_ASSET_ROOTS`. Everything else answers `404` with body `Not found`, decided before any login redirect. `/_next/static/*` and `/favicon.ico` never reach the proxy (matcher) and are served as on every host; `/_next/image` now passes the proxy and answers 404 on the companion host.
- Contract this plan sets for Part 3 (companion image): it forwards with `Host: <EXULU_COMPANION_HOST>` and `X-Forwarded-Proto: https`, and forwards the paths above plus `/_next/static/*` and `/favicon.ico`; it must NOT forward `/_next/image`.
- A companion account is a `users` row with `type = 'external'`, role name `external`, and `super_admin` not true; when several rows share the email (case-insensitive), every one must qualify, otherwise none does.
- On the companion host the login is email + password only, whatever `AUTH_MODE`, Google or Microsoft say; a refused account gets NextAuth's `CredentialsSignin`, which renders the existing neutral `"Incorrect email or password."`.
- The agent panel is not offered on the companion host (the standalone share route already passes no `panel`, `app/artifacts/[artifact_name]/artifact-frame.tsx:185-200`; keep it so).
- Copy: English below is fixed; every key also goes into `messages/de.json` (German, "du"), `npm run check-messages` passes. Server components never call `getTranslations`.
- Before each commit: `npx vitest run <changed test files>`, `npx tsc --noEmit`, `npx eslint <changed paths>`. Conventional Commits.

## Review Focus

1. **Paths that look like an artifact but are not one** on the companion host — `/artifacts`, `/artifacts/open/x`, `/artifacts/x/content/extra`, `/artifacts/%E0%A4%A` (malformed encoding) → 404 without a backend call; `/artifacts/x/` behaves like `/artifacts/x`. Tests in Task 1.
2. **Backend slow, down or answering something other than 204** to `/external` (200, 302, 404, 500, timeout, `BACKEND` or key unset) → 404, never a 500 and never a pass. Tests in Task 2.
3. **An internal account on the companion host** — signing in there (neutral refusal), or a session cookie obtained on the internal host replayed on the companion host → the page shows "You don't have access to this artifact", identity and content answer 403. Tests in Tasks 3 and 4.
4. **Two accounts with one email** (internal staff `a@x.de` and an external `A@x.de`) → the companion gate fails closed; "Add external user" refuses an email that exists. Tests in Tasks 3 and 9.
5. **A released share moved off login or off teams** — sharing dialog switched to "Public" or to roles, bulk "Who can open" set to public → the dialog blocks Save with the needs-team sentence or sends `external_access: false`; bulk sends `external_access: false`; never a bare backend 400. Tests in Task 6.

---

### Task 1: The companion host class

**Files:**
- Modify: `lib/host-routing.ts:3-37` (header comment, types), `:71-82` (`readHostRoutingConfig`), `:94-126` (`decideHostRouting`), `:134-148` (`knownHosts`)
- Test: `lib/host-routing.test.ts` (extend; update the two literal config expectations near `:135-160`)

**Interfaces:**
- Produces:
  - `HostRoutingConfig.companionHost: string | null` (from `EXULU_COMPANION_HOST`, through `normalizeHost`)
  - `HostDecision` gains `{ kind: "companionArtifact"; name: string }` (`name` decoded)
  - `decideHostRouting(host, pathname, config, forwardedHost?: string | null): HostDecision`
  - `isCompanionRequest(host: string | null | undefined, forwardedHost: string | null | undefined, config: HostRoutingConfig): boolean`
  - `isApiPath(pathname: string): boolean` (`/api` and under)
  - `knownHosts` includes `companionHost`, and is non-null when only `companionHost` is set

- [ ] **Step 1: Write the failing tests:**

```ts
const withCompanion: HostRoutingConfig = { ...config, companionHost: "cockpit.example.com" };
const comp = (p: string, fwd?: string) => decideHostRouting("cockpit.example.com", p, withCompanion, fwd);

it.each(["/login", "/api/auth/session", "/api/auth/callback/credentials", "/fonts/inter.woff2", "/manifest.webmanifest"])
  ("companion host serves %s", (p) => expect(comp(p)).toEqual({ kind: "next" }));
it("an artifact and its two sub-routes are a release check", () => {
  expect(comp("/artifacts/sea-cockpit-pch")).toEqual({ kind: "companionArtifact", name: "sea-cockpit-pch" });
  expect(comp("/artifacts/sea-cockpit-pch/identity")).toEqual({ kind: "companionArtifact", name: "sea-cockpit-pch" });
  expect(comp("/artifacts/sea-cockpit-pch/content")).toEqual({ kind: "companionArtifact", name: "sea-cockpit-pch" });
  expect(comp("/artifacts/sea-cockpit-pch/")).toEqual({ kind: "companionArtifact", name: "sea-cockpit-pch" });
  expect(comp("/artifacts/report%20v2.pdf")).toEqual({ kind: "companionArtifact", name: "report v2.pdf" });
});
it.each(["/", "/chat", "/users", "/companion", "/public/agents", "/artifacts", "/artifacts/", "/artifacts/open",
  "/artifacts/open/x", "/artifacts/x/content/extra", "/artifacts/x/versions", "/artifacts/%E0%A4%A",
  "/api/config", "/api/public-auth/ensure-user", "/api/feedback/bug", "/api/skills"])
  ("companion host closes %s", (p) => expect(comp(p)).toEqual({ kind: "notFound" }));
it("a forwarded host naming the companion turns its rules on, never off", () => {
  expect(decideHostRouting("newton-intern.example.com", "/chat", withCompanion, "cockpit.example.com")).toEqual({ kind: "notFound" });
  expect(decideHostRouting("cockpit.example.com", "/chat", withCompanion, "newton-intern.example.com")).toEqual({ kind: "notFound" });
});
it("companion rules work without a public host", () =>
  expect(decideHostRouting("cockpit.example.com", "/chat", { publicHost: null, internalHost: null, redirectHosts: [], companionHost: "cockpit.example.com" })).toEqual({ kind: "notFound" }));
it("API paths keep today's behaviour on every other host", () => {
  expect(on("newton.example.com", "/api/public-auth/ensure-user")).toEqual({ kind: "next" });
  expect(on("old-123.run.app", "/api/config")).toEqual({ kind: "next" });
  expect(on("newton-intern.example.com", "/api/config")).toEqual({ kind: "next" });
});
it("knownHosts lists the companion, also without a public host", () =>
  expect(knownHosts({ publicHost: null, internalHost: null, redirectHosts: [], companionHost: "cockpit.example.com" }, {})).toEqual(["cockpit.example.com"]));
it("isCompanionRequest reads host and forwarded host, port-insensitive", () => {
  expect(isCompanionRequest("cockpit.example.com:443", null, withCompanion)).toBe(true);
  expect(isCompanionRequest("x", "Cockpit.Example.com", withCompanion)).toBe(true);
  expect(isCompanionRequest("cockpit.example.com", null, { ...withCompanion, companionHost: null })).toBe(false);
});
```

- [ ] **Step 2: Run** `npx vitest run lib/host-routing.test.ts` — Expected: FAIL (`companionHost` / `isCompanionRequest` unknown).
- [ ] **Step 3: Implement.** In `decideHostRouting`, the companion branch runs first (before the `!publicHost` early return); then, for every other host class, `isApiPath(pathname)` → `next` (the proxy did not see `/api` before Task 2, so this keeps today's behaviour); then the existing rules unchanged. Segment parsing: drop empty segments, `decodeURIComponent` in try/catch (failure → `notFound`). Document `EXULU_COMPANION_HOST`, `EXULU_COMPANION_KEY`, the `AUTH_TRUST_HOST` requirement and the `COMPANION_S3_*` line in the header comment.
- [ ] **Step 4: Run** the file — Expected: PASS, existing tests included.
- [ ] **Step 5: Commit** `feat(companion): companion host class in host routing`

### Task 2: Release check in the proxy; key stays on the server

**Files:**
- Create: `lib/companion/server.ts`, `lib/companion/server.test.ts`, `lib/companion/key-boundary.test.ts`
- Modify: `proxy.ts:40-135` (`buildCsp`), `:137-211` (`proxy`, now `async`), `:213-217` (matcher)
- Test: `proxy.test.ts:80-182` (extend; the last test awaits `proxy(...)`)

**Interfaces:**
- Consumes: Task 1 (`decideHostRouting` with `forwardedHost`, `isCompanionRequest`, `isApiPath`).
- Produces (`lib/companion/server.ts`, server only):
  - `export const COMPANION_HEADER = "x-exulu-companion"`
  - `export function companionOrigin(env?: Record<string, string | undefined>): string | null` — `https://` + trimmed, lower-cased `EXULU_COMPANION_HOST` (port kept); null when unset or not a bare host.
  - `export async function isReleasedExternally(name: string, deps?: { env?: Record<string, string | undefined>; fetch?: typeof fetch }): Promise<boolean>` — `GET ${BACKEND}/shared-artifacts/${encodeURIComponent(name)}/external` with the header, `cache: "no-store"`, `redirect: "manual"`, `signal: AbortSignal.timeout(5000)`; true only for status `204`; false without calling fetch when `BACKEND` or the key is unset; never throws. No caching (a revoked release must close at once — planner's call).
  - `buildCsp(options?: { companionOrigin?: string | null }): string` — adds the origin to `connect-src` (the artifact runs in an opaque-origin sandbox, so `'self'` cannot be relied on for its `/graphql` calls).
  - matcher `'/((?!_next/static|_next/image|favicon.ico).*)'`.

- [ ] **Step 1: Write the failing tests.** `server.test.ts`:

```ts
const env = { BACKEND: "http://backend.test", EXULU_COMPANION_KEY: "k".repeat(32), EXULU_COMPANION_HOST: "Cockpit.Example.com" };
const res = (status: number) => vi.fn(async () => ({ status }) as Response);
test("204 is released and the key travels in the header", async () => {
  const f = res(204);
  expect(await isReleasedExternally("sea cockpit", { env, fetch: f })).toBe(true);
  expect(f).toHaveBeenCalledWith("http://backend.test/shared-artifacts/sea%20cockpit/external",
    expect.objectContaining({ headers: { "x-exulu-companion": "k".repeat(32) }, redirect: "manual", cache: "no-store" }));
});
test.each([200, 302, 404, 410, 500])("%i is not released", async (s) => expect(await isReleasedExternally("a", { env, fetch: res(s) })).toBe(false));
test("a rejected fetch or timeout is not released", async () =>
  expect(await isReleasedExternally("a", { env, fetch: vi.fn(async () => { throw new DOMException("t", "TimeoutError"); }) })).toBe(false));
test("no key or no backend: false, fetch not called", async () => {
  const f = res(204);
  expect(await isReleasedExternally("a", { env: { BACKEND: "http://b" }, fetch: f })).toBe(false);
  expect(await isReleasedExternally("a", { env: { EXULU_COMPANION_KEY: "k" }, fetch: f })).toBe(false);
  expect(f).not.toHaveBeenCalled();
});
test("companionOrigin", () => {
  expect(companionOrigin(env)).toBe("https://cockpit.example.com");
  expect(companionOrigin({ EXULU_COMPANION_HOST: "cockpit.example.com:8443" })).toBe("https://cockpit.example.com:8443");
  expect(companionOrigin({ EXULU_COMPANION_HOST: "https://x/y" })).toBeNull();
  expect(companionOrigin({})).toBeNull();
});
```

  `proxy.test.ts`, with `EXULU_COMPANION_HOST: "cockpit.example.com"`, `EXULU_COMPANION_KEY: "k".repeat(32)`, `BACKEND: "http://backend.test"` added to `HOSTS` and `fetch` stubbed per test:
  - `/artifacts/sea-cockpit-pch` with backend 204 → status 200, `content-security-policy` `connect-src` contains `https://cockpit.example.com`; with backend 404 → 404, body `Not found`, no `location` header (no login redirect);
  - `/chat`, `/api/config`, `/public/agents` on the companion host → 404 and `fetch` not called;
  - `/api/auth/session` and `/login` on the companion host → 200, `fetch` not called;
  - `/api/config` on the internal host → 200 and no `content-security-policy` header added (API responses untouched, as before);
  - no response in this block contains `"k".repeat(32)` in its body or any header value.

  `key-boundary.test.ts` (reads the source tree with `node:fs`):

```ts
test("only lib/companion/server.ts reads the companion key", () =>
  expect(filesContaining("EXULU_COMPANION_KEY", ["app", "components", "lib", "hooks", "proxy.ts", "instrumentation.ts"])
    .filter((f) => !f.endsWith(".test.ts") && !f.endsWith(".test.tsx"))).toEqual(["lib/companion/server.ts"]));
test("no client module imports the server module", () =>
  expect(clientModules().filter((f) => read(f).includes("lib/companion/server"))).toEqual([]));
test("next.config.js does not expose companion settings", () => expect(read("next.config.js")).not.toContain("EXULU_COMPANION"));
```
  (`clientModules()` = `.ts/.tsx` files whose first statement is `"use client"`.)

- [ ] **Step 2: Run** `npx vitest run lib/companion proxy.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement** `lib/companion/server.ts` and the proxy: decide with `request.headers.get('host')` and `request.headers.get('x-forwarded-host')`; `notFound` → 404 as today; `companionArtifact` → `await isReleasedExternally(name)` or 404; then, for `isApiPath`, return `NextResponse.next()` untouched; otherwise as today, with `buildCsp({ companionOrigin: isCompanionRequest(...) ? companionOrigin() : null })`.
- [ ] **Step 4: Run** the three files — Expected: PASS.
- [ ] **Step 5: Commit** `feat(companion): proxy serves only released artifacts on the companion host`

### Task 3: Sign-in on the companion host: credentials only, external accounts only

**Files:**
- Create: `lib/companion/account.ts`, `lib/companion/account.test.ts`, `lib/companion/auth-actions.ts`, `lib/companion/auth-actions.test.ts`, `lib/auth/authorize-credentials.ts`, `lib/auth/authorize-credentials.test.ts`, `app/api/auth/[...nextauth]/route.test.ts`
- Modify: `app/api/auth/[...nextauth]/options.ts:64-106` (authorize delegates), `app/api/auth/[...nextauth]/route.ts:21-27, 74-86`

**Interfaces:**
- Consumes: `readHostRoutingConfig`, `isCompanionRequest`, `knownHosts` (Task 1).
- Produces:
  - `type CompanionAccountRow = { type?: string | null; super_admin?: boolean | null; role_name?: string | null }`
  - `isCompanionAccount(row: CompanionAccountRow): boolean` — `type === "external" && role_name === "external" && super_admin !== true`
  - `companionAccountsAllowed(rows: CompanionAccountRow[]): boolean` — non-empty and every row qualifies
  - `loadCompanionAccountRows(email: string): Promise<CompanionAccountRow[]>` — one query on `pool`: `SELECT users.type, users.super_admin, roles.name AS role_name FROM users LEFT JOIN roles ON users.role = roles.id WHERE LOWER(users.email) = LOWER($1)`
  - `isCompanionViewer(email: string | null | undefined): Promise<boolean>` — false for empty email or a failed query
  - `isCompanionAuthAction(method: string, pathname: string): boolean` — true only for `GET /api/auth/csrf`, `GET /api/auth/session`, `GET /api/auth/providers`, `GET /api/auth/error`, `GET|POST /api/auth/signout`, `POST /api/auth/callback/credentials`, `POST /api/auth/_log`
  - `authorizeCredentials(credentials: { email?: string; password?: string } | undefined, headers: Record<string, string | undefined> | undefined, deps: { query: (sql: string, params: unknown[]) => Promise<{ rows: any[] }>; compare: (plain: string, hash: string) => Promise<boolean>; config: HostRoutingConfig; now?: () => Date }): Promise<any | null>` — today's behaviour (`options.ts:76-100`, including the unverified-external skip and the `last_used` update), with the select joined to `roles` for `role_name`; on a companion request (`headers.host` / `headers["x-forwarded-host"]`) it returns null unless `companionAccountsAllowed(rows)`.

- [ ] **Step 1: Write the failing tests.** `authorize-credentials.test.ts` (stub `query` returning rows, `compare` = equality, companion config `cockpit.example.com`):

```ts
const ext = { id: 7, email: "a@p.de", type: "external", role_name: "external", super_admin: false, emailVerified: "2026-12-01", password: "pw" };
const staff = { id: 1, email: "s@m.de", type: "user", role_name: "default", super_admin: false, emailVerified: "2026-01-01", password: "pw" };
const onCompanion = { host: "cockpit.example.com" }, onIntern = { host: "imp.intern" };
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
test("internal host: behaviour unchanged", async () => {
  expect(await run([staff], onIntern)).toMatchObject({ id: 1 });
  expect(await run([ext], onIntern)).toMatchObject({ id: 7 });
});
test("last_used is written only on success", async () => { /* query called with UPDATE only for the accepted case */ });
```

  `account.test.ts`: `isCompanionAccount` truth table (the four cases above); `companionAccountsAllowed([])` is false. `auth-actions.test.ts`: each allowed pair true; `POST /api/auth/signin/email`, `GET /api/auth/signin/google`, `GET /api/auth/callback/google`, `GET /api/auth/callback/azure-ad`, `GET /api/auth/signin`, `POST /api/auth/callback/email` false. `route.test.ts` (mock `next-auth` default export and `./options`): on `cockpit.example.com`, `POST /api/auth/signin/email` and `GET /api/auth/signin/google` → 404 and the NextAuth handler not called; `POST /api/auth/callback/credentials` → handler called; on the internal host `POST /api/auth/signin/email` still reaches the rate limiter and the handler.

- [ ] **Step 2: Run** `npx vitest run lib/companion lib/auth app/api/auth` — Expected: FAIL.
- [ ] **Step 3: Implement.** `options.ts` keeps the provider; its `authorize(credentials, req)` acquires a client and calls `authorizeCredentials(credentials, req?.headers, { query: client.query.bind(client), compare: bcrypt.compare, config: readHostRoutingConfig() })`, releasing in `finally`. In `route.ts`, a companion request whose `(req.method, new URL(req.url).pathname)` fails `isCompanionAuthAction` gets `404` before `untrustedHost` and `limited`.
- [ ] **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: Commit** `feat(companion): companion host signs in external accounts with password only`

### Task 4: Artifact routes and the login page on the companion host

**Files:**
- Create: `app/(authentication)/login-config.ts`, `app/(authentication)/login-config.test.ts`, `app/artifacts/[artifact_name]/companion-gate.ts`, `app/artifacts/[artifact_name]/companion-gate.test.ts`
- Modify: `app/artifacts/[artifact_name]/identity/route.ts:35-133` (gate after the token check `:82-84`; origin at `:125`), `app/artifacts/[artifact_name]/content/route.ts:45-48`, `app/artifacts/[artifact_name]/page.tsx:40-48`, `app/(authentication)/layout.tsx:43-56`
- Test: `app/artifacts/[artifact_name]/identity/route.test.ts` (change `:12` to `const req = { headers: new Headers({ host: "imp.intern" }) } as any`), `app/artifacts/[artifact_name]/content/route.test.ts`

**Interfaces:**
- Consumes: `isCompanionRequest`, `readHostRoutingConfig` (Task 1); `companionOrigin` (Task 2); `isCompanionViewer` (Task 3).
- Produces:
  - `companionGate(headers: { get(name: string): string | null }, email: string | null | undefined): Promise<"not_companion" | "allowed" | "denied">` — `not_companion` without a DB call when the request is not a companion request.
  - Identity route on a companion request: `403` (empty body, `Cache-Control: private, no-store`) when `denied`; otherwise `backendOrigin: companionOrigin()` instead of `new URL(process.env.BACKEND).origin`; `502` if `companionOrigin()` is null.
  - Content route: `403` when `denied` (regular shares only).
  - Page: `<Centered title="You don't have access to this artifact" />` when `denied`, checked right after `serverSideAuthCheck` (`headers()` from `next/headers` for the host).
  - `loginConfigFor(env: Record<string, string | undefined>, companion: boolean): { backend: string; google_client_id: string; microsoft_enabled: boolean; auth_mode: string; public_auth: { otp_available: boolean } }` — non-companion: exactly today's values from `layout.tsx:48-56`; companion: `{ backend: "", google_client_id: "", microsoft_enabled: false, auth_mode: "password", public_auth: { otp_available: false } }`.

- [ ] **Step 1: Write the failing tests.** In `identity/route.test.ts` (env `EXULU_COMPANION_HOST=cockpit.example.com`, `vi.mock("@/lib/companion/account", () => ({ isCompanionViewer: viewer }))`):

```ts
test("on the companion host the artifact talks to the companion", async () => {
  viewer.mockResolvedValue(true);
  stubFetch(grantingMeta);
  const res = await GET({ headers: new Headers({ host: "cockpit.example.com" }) } as any, { params });
  expect((await res.json()).backendOrigin).toBe("https://cockpit.example.com");
});
test("an internal session replayed on the companion host gets no token", async () => {
  viewer.mockResolvedValue(false);
  stubFetch(grantingMeta);
  const res = await GET({ headers: new Headers({ host: "cockpit.example.com" }) } as any, { params });
  expect(res.status).toBe(403);
  expect(await res.text()).toBe("");
});
test("internal host: backend origin as before, no account lookup", async () => {
  stubFetch(grantingMeta);
  expect((await (await GET(req, { params })).json()).backendOrigin).toBe("http://backend.test");
  expect(viewer).not.toHaveBeenCalled();
});
```
  Same denied case for the content route (403, backend `/content` not fetched). `companion-gate.test.ts`: the three outcomes. `login-config.test.ts`: with `AUTH_MODE=otp`, `GOOGLE_CLIENT_ID=g`, Microsoft env set, `EMAIL_SERVER_HOST` set, `BACKEND=http://b` → non-companion returns those values; companion returns the fixed object above.

- [ ] **Step 2: Run** `npx vitest run app/artifacts "app/(authentication)"` — Expected: FAIL.
- [ ] **Step 3: Implement.** `layout.tsx` reads `host` / `x-forwarded-host` from `await headers()` and uses `loginConfigFor(process.env, isCompanionRequest(...))`. `login.tsx` needs no change: with `auth_mode: "password"` and no OAuth config it renders email + password only.
- [ ] **Step 4: Run** — Expected: PASS, existing identity/content tests included.
- [ ] **Step 5: Commit** `feat(companion): artifact routes and login page on the companion host`

### Task 5: REST module and hooks for the companion endpoints

**Files:**
- Create: `lib/api/companion.ts`, `lib/api/companion.test.ts`, `lib/companion/use-companion.ts`
- Modify: `lib/api/shared-artifacts.ts:18-34` (`CreateShareInput`), `:103-123` (`ShareSettings`), `:125-147` (`UpdateShareInput`) — each gains `external_access?: boolean`

**Interfaces:**
- Produces (`lib/api/companion.ts`, client-safe, no env access):
  - `type CompanionStatus` — the four shapes of Global Constraints, `checkedAt: string`, `version: string`, `host: string`
  - `interface ReleasedTeam { id: string; name: string; users: number }`, `interface ReleasedArtifact { name: string; teams: ReleasedTeam[] }`
  - `parseCompanionStatus(json: unknown): CompanionStatus` — throws `Error("Unexpected companion status.")` on any other shape
  - `parseReleased(json: unknown): ReleasedArtifact[]` — `[]` for a malformed body; drops malformed items
  - `externalArtifactUrl(host: string, name: string): string` — `` `https://${host}/artifacts/${encodeURIComponent(name)}` ``
  - `releasedByTeam(items: ReleasedArtifact[]): Map<string, string[]>` — team id → share names, sorted
  - `companionApi.status(refresh?: boolean): Promise<CompanionStatus>` (`GET /companion/status` or `?refresh=1`), `companionApi.released(): Promise<ReleasedArtifact[]>` — both through `request()` from `lib/api/client.ts`
- Produces (`lib/companion/use-companion.ts`, pattern of `lib/credentials.ts:44-75`):
  - `useCompanionStatus(enabled: boolean): { status: CompanionStatus | null; loading: boolean; error: Error | null; check: () => void }` — no request while `enabled` is false; `check()` refetches with `refresh = true`
  - `useReleasedArtifacts(enabled: boolean): { items: ReleasedArtifact[] | null; loading: boolean; error: Error | null; refetch: () => void }`

- [ ] **Step 1: Write the failing tests:**

```ts
test("parses each state", () => {
  expect(parseCompanionStatus({ state: "not_configured" })).toEqual({ state: "not_configured" });
  expect(parseCompanionStatus({ state: "connected", host: "cockpit.example.com", version: "1.0", checkedAt: "2026-12-02T09:14:00Z" }).state).toBe("connected");
  expect(() => parseCompanionStatus({ state: "connected" })).toThrow("Unexpected companion status.");
  expect(() => parseCompanionStatus("<html>")).toThrow();
});
test("external URL", () => expect(externalArtifactUrl("cockpit.example.com", "sea cockpit/pch")).toBe("https://cockpit.example.com/artifacts/sea%20cockpit%2Fpch"));
test("released by team", () =>
  expect(releasedByTeam([{ name: "b", teams: [{ id: "t1", name: "PCH", users: 4 }] }, { name: "a", teams: [{ id: "t1", name: "PCH", users: 4 }] }]).get("t1")).toEqual(["a", "b"]));
test("status(true) asks the backend to skip its cache", async () => { /* mock request: called with "/companion/status?refresh=1", "GET" */ });
test("parseReleased tolerates garbage", () => expect(parseReleased({ items: [{ name: 3 }] })).toEqual([]));
```

- [ ] **Step 2: Run** `npx vitest run lib/api/companion.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** — Expected: PASS; `npx tsc --noEmit` clean.
- [ ] **Step 5: Commit** `feat(companion): REST module for companion status and released artifacts`

### Task 6: The release switch in the sharing form and the payload contract

**Files:**
- Create: `components/artifacts/external-release.ts`, `components/artifacts/external-release.test.ts`, `components/artifacts/external-release-field.tsx`, `components/artifacts/external-release-field.test.tsx`
- Modify: `app/(application)/artifacts/components/sharing-form.tsx:36-43, 47-61, 105-122, 127-136`, `sharing-dialog.tsx:33, 46-58, 68-70, 111`, `create-dialog.tsx:113, 160`, `app/(application)/artifacts/bulk-ops.ts:51-57`, `messages/en.json` + `messages/de.json` (`artifacts.externalRelease.*`)
- Test: `sharing-form.test.tsx` (extend), `app/(application)/artifacts/bulk-ops.test.ts` (create; `bulkSharingPayload` has no test today — `bulk.test.ts` covers `bulk.ts`)

**Interfaces:**
- Consumes: `useCompanionStatus`, `externalArtifactUrl` (Task 5); `UserContext` from `app/(application)/authenticated`; `ConfigContext` (`entitlements.rbac`).
- Produces:
  - `externalReleaseBlocker(input: { externalAccess: boolean | undefined; authMode: ShareAuthMode; rightsMode: string; teamCount: number }): "needs_team" | null` — `"needs_team"` when `externalAccess === true && authMode === "regular" && (rightsMode !== "teams" || teamCount === 0)`
  - `ExternalReleaseField(props: { shareName: string; value: boolean; onChange: (next: boolean) => void; blocker: "needs_team" | null; disabled?: boolean }): JSX.Element | null` — null unless the viewer is a super admin; calls `useCompanionStatus(viewerIsSuperAdmin)` itself (so no request for anyone else); switch disabled unless status is `connected` and `entitlements.rbac === true`
  - `SharingValue.externalAccess?: boolean` (undefined = the form never learned the flag; nothing is sent)
  - `sharingPayload(value)` adds `external_access`: omitted when `externalAccess === undefined`; `value.externalAccess` when `authMode === "regular"`; `false` otherwise
  - `bulkSharingPayload(value)` adds `external_access: false` when `authMode !== "regular" || rightsMode !== "teams"`; nothing otherwise (a bulk change never releases)
  - `SharingFormProps.shareName?: string` (the field renders only when given)

  Copy (`artifacts.externalRelease.*`): label `Release externally via companion server`; on: `Reachable outside your network at:` + URL with copy (`CopyField`); not connected: `The companion server is not connected.` + link `Open companion server settings` → `/companion`; needs team: `External release requires at least one team under “Who can access”.`; no licence: `External release requires the RBAC licence.`

- [ ] **Step 1: Write the failing tests:**

```ts
// sharing-form.test.tsx
const regular = { authMode: "regular", expiry: "never", rightsMode: "teams", rbac: { users: [], roles: [], teams: [{ id: "t1", rights: "read" }] }, agentSlots: [] } as any;
test("released regular share sends the flag", () => expect(sharingPayload({ ...regular, externalAccess: true }).external_access).toBe(true));
test("unknown flag is not sent", () => expect("external_access" in sharingPayload(regular)).toBe(false));
test("moving a share off login clears the release in the same request", () =>
  expect(sharingPayload({ ...regular, authMode: "public", externalAccess: true }).external_access).toBe(false));
// external-release.test.ts
test("needs a team", () => {
  expect(externalReleaseBlocker({ externalAccess: true, authMode: "regular", rightsMode: "roles", teamCount: 2 })).toBe("needs_team");
  expect(externalReleaseBlocker({ externalAccess: true, authMode: "regular", rightsMode: "teams", teamCount: 0 })).toBe("needs_team");
  expect(externalReleaseBlocker({ externalAccess: true, authMode: "regular", rightsMode: "teams", teamCount: 1 })).toBeNull();
  expect(externalReleaseBlocker({ externalAccess: false, authMode: "regular", rightsMode: "private", teamCount: 0 })).toBeNull();
});
// bulk
test("bulk public clears the release", () =>
  expect(bulkSharingPayload({ authMode: "public", password: "", rightsMode: "public", rbac: EMPTY })).toMatchObject({ external_access: false }));
test("bulk regular+teams leaves the release alone", () =>
  expect("external_access" in bulkSharingPayload({ authMode: "regular", password: "", rightsMode: "teams", rbac: EMPTY })).toBe(false));
```

  `external-release-field.test.tsx` (jsdom; mock `@/lib/companion/use-companion`, provide `UserContext` and `ConfigContext`): renders nothing for a non-super-admin and `useCompanionStatus` was called only with `false`; status `unreachable` → switch disabled and link to `/companion` present; `connected` + value on → shows `https://cockpit.example.com/artifacts/sea-cockpit-pch`; `entitlements.rbac` false → licence sentence, switch disabled; blocker `needs_team` → the needs-team sentence.

- [ ] **Step 2: Run** `npx vitest run components/artifacts "app/(application)/artifacts"` — Expected: FAIL.
- [ ] **Step 3: Implement.** `SharingForm` renders `ExternalReleaseField` inside the `regular` branch after `RBACControl` with `value={value.externalAccess ?? false}`, `blocker={externalReleaseBlocker(...)}` (team count from `value.rbac.teams.length`). `SharingDialog` seeds `externalAccess` from `typeof s.external_access === "boolean" ? s.external_access : undefined`, passes `shareName={name}`, and disables Save while the blocker is set. `CreateDialog` passes `shareName={slug}` and keeps `externalAccess` undefined until toggled. Backend 400/403 texts already reach the existing `toast.error(..., { description: err.message })`; leave that path.
- [ ] **Step 4: Run** — Expected: PASS; `npm run check-messages` passes.
- [ ] **Step 5: Commit** `feat(companion): release switch in the sharing dialogs`

### Task 7: The release switch in the file share dialog

**Files:**
- Modify: `components/artifacts/share-artifact-dialog.tsx:149-226` (state, `submit`), `:340-361` (regular branch), `:382-418` (success view)
- Create: `components/artifacts/share-artifact-dialog.test.tsx`

**Interfaces:**
- Consumes: `ExternalReleaseField`, `externalReleaseBlocker` (Task 6); `useCompanionStatus`, `externalArtifactUrl` (Task 5).
- Produces: `create` payload carries `external_access` only when the switch was touched and `authMode === "regular"`; "Create link" disabled while the blocker is set; when released, the success view shows the external URL (labelled `External link`) above the existing link, and the external URL is the one copied to the clipboard (spec §9: "shows and copies the external URL").

- [ ] **Step 1: Write the failing test** (jsdom; mock `@/lib/api/shared-artifacts`, `@/lib/companion/use-companion` → connected `cockpit.example.com`, and `@/components/rbac` with a stub button that calls `onChange("teams", [], [], [{ id: "t1", rights: "read" }])`; super-admin `UserContext`; `entitlements.rbac: true`):

```ts
test("releasing sends the flag and copies the external URL", async () => {
  // toggle the switch → Create link disabled; click the RBAC stub → enabled; create
  expect(create).toHaveBeenCalledWith(expect.objectContaining({ auth_mode: "regular", rights_mode: "teams", external_access: true }));
  expect(clipboard.writeText).toHaveBeenCalledWith("https://cockpit.example.com/artifacts/report-pdf");
});
test("a public link never carries the flag", async () => {
  // choose Public, create
  expect(create.mock.calls[0][0]).not.toHaveProperty("external_access");
});
```

- [ ] **Step 2: Run** `npx vitest run components/artifacts/share-artifact-dialog.test.tsx` — Expected: FAIL.
- [ ] **Step 3: Implement.** The dialog's own copy stays hard-coded English as it is today; the switch brings its i18n strings from Task 6.
- [ ] **Step 4: Run** — Expected: PASS; `npx vitest run "app/(application)/projects"` still green (two tests mock this dialog).
- [ ] **Step 5: Commit** `feat(companion): release switch when sharing a file`

### Task 8: Users → External tab; the Users tab stops showing external accounts

**Files:**
- Create: `app/(application)/users/user-filters.ts`, `app/(application)/users/user-filters.test.ts`, `app/(application)/users/components/external-tab.tsx`, `app/(application)/users/components/external-tab.test.tsx`
- Modify: `app/(application)/users/hooks.ts:78-124` (`UserFilters` moves to `user-filters.ts` and is re-exported; `useUsersQuery(filters, scope)`), `app/(application)/users/components/access-surface.tsx:42-52, 66-88, 107-157, 171-202`, `messages/en.json` + `de.json` (`access.tabs.external`, `access.external.*`)

**Interfaces:**
- Consumes: `useReleasedArtifacts`, `releasedByTeam` (Task 5); `useTeamsQuery` (`hooks.ts:342`); `UserDetailPanel` (`components/user-detail-panel.tsx`); `useRemoveUsers`; `DataTable`, `ListDetail`, `RelativeTime` primitives (wire as `users-tab.tsx:497-560` does).
- Produces:
  - `type UserScope = "internal" | "external"`
  - `composeUserFilters(filters: UserFilters, scope: UserScope): Array<Record<string, unknown>>` — internal: today's list (`hooks.ts:104-113`) plus `{ type: { ne: "external" } }`; external: the email filter (if any) plus `{ type: { eq: "external" } }` and no role/team filter
  - `useUsersQuery(filters: UserFilters, scope: UserScope = "internal")`
  - `AccessTab = "users" | "roles" | "teams" | "external"`, tab order Users · Roles · Teams · External (planner's call: existing tabs keep their position); URL namespace `externalQ`
  - `ExternalTab(props: { viewerId: string | number | undefined; viewerIsSuperAdmin: boolean; addOpen: boolean; onAddOpenChange: (open: boolean) => void })` — columns `Email`, `Team` (name via teams map, id while loading), `Released artifacts` (super admins only; `useReleasedArtifacts(viewerIsSuperAdmin)`; names joined, `—` when none), `Last login` (`last_used` as `RelativeTime`, `Never` when null); row click opens `UserDetailPanel` (reset password, team change and delete come from there); empty state `No external users yet.`

- [ ] **Step 1: Write the failing tests:**

```ts
test("internal scope excludes api and external accounts", () =>
  expect(composeUserFilters({ email: "a" }, "internal")).toEqual([
    { email: { contains: "a" } }, { type: { ne: "api" } }, { type: { ne: "external" } }]));
test("external scope lists only external accounts", () =>
  expect(composeUserFilters({ email: "", role: "r", team: "t" }, "external")).toEqual([{ type: { eq: "external" } }]));
```
  `external-tab.test.tsx` (jsdom; mock `../hooks` and `@/lib/companion/use-companion`): a user in team `t1` with `last_used: null` renders `Porsche PCH`, `sea-cockpit-pch` and `Never`; for `viewerIsSuperAdmin: false` the `Released artifacts` header is absent and `useReleasedArtifacts` was called with `false`; a self-registered guest (team = id of team `external`) is listed.

- [ ] **Step 2: Run** `npx vitest run "app/(application)/users"` — Expected: FAIL.
- [ ] **Step 3: Implement.** `AccessSurface`: primary and mobile action on the External tab is `Add external user` (super admins only); `?new=1` on that tab opens it; render `ExternalTab` for `activeTab === "external"` with the dialog flag (the dialog itself is Task 9; until then the flag opens nothing — keep the prop).
- [ ] **Step 4: Run** — Expected: PASS; `npm run check-messages` passes.
- [ ] **Step 5: Commit** `feat(companion): external users tab`

### Task 9: Add external user

**Files:**
- Create: `app/(application)/users/external-user.ts`, `app/(application)/users/external-user.test.ts`, `app/(application)/users/components/add-external-user-dialog.tsx`, `app/(application)/users/components/add-external-user-dialog.test.tsx`
- Modify: `app/(application)/users/queries.ts:133-157` (`CREATE_USER` gains `$role: String`, `$team: String` and the two input fields), `app/(application)/users/hooks.ts:227-241` (`useCreateUser` input gains `role?`, `team?`), `components/external-tab.tsx` (render the dialog), `messages/*.json` (`access.external.add.*`)

**Interfaces:**
- Consumes: `generateSecurePassword` (`hooks.ts:58`), `useUserRolesQuery`, `TeamSelector` (`components/widgets/team-selector.tsx`), `CopyField`, `GET_USERS`.
- Produces:
  - `externalUserInput(input: { email: string; password: string; teamId: string; roleId: string; now: Date }): { email: string; password: string; type: "external"; role: string; team: string; emailVerified: string }` — email trimmed and lower-cased, `emailVerified = now.toISOString()`
  - `validateExternalUser(input: { email: string; password: string; teamId: string | null; roleId: string | null }): "emailInvalid" | "teamRequired" | "passwordTooShort" | "roleMissing" | null` — password minimum 12 characters (the generator's length)
  - `AddExternalUserDialog(props: { open: boolean; onOpenChange: (open: boolean) => void })` — fields Email, Team (required), Initial password (pre-filled by `generateSecurePassword()`, editable, `CopyField` to copy); before creating, `GET_USERS` with `filters: [{ email: { eq: <normalised> } }]` (no type filter) — any hit → `An account with this email already exists.` and no create; the role id is the row of `rolesPagination` named `external`.

  Copy: title `Add external user`; description `External users sign in on the companion server with email and password. They see only what is released to their team.`; hint `Pass this password on yourself. It is not sent by email.`; errors `Enter a valid email address.`, `Choose a team.`, `Use at least 12 characters.`, `The role “external” does not exist on this instance.`, `An account with this email already exists.`; success toast `External user created`.

- [ ] **Step 1: Write the failing tests:**

```ts
test("creates type and role external, verified, with team and password", () =>
  expect(externalUserInput({ email: " Anna@Porsche.DE ", password: "x".repeat(12), teamId: "t1", roleId: "r-ext", now: new Date("2026-12-02T10:00:00Z") }))
    .toEqual({ email: "anna@porsche.de", password: "x".repeat(12), type: "external", role: "r-ext", team: "t1", emailVerified: "2026-12-02T10:00:00.000Z" }));
test("validation", () => {
  expect(validateExternalUser({ email: "a@b.de", password: "x".repeat(12), teamId: null, roleId: "r" })).toBe("teamRequired");
  expect(validateExternalUser({ email: "a@b.de", password: "short", teamId: "t", roleId: "r" })).toBe("passwordTooShort");
  expect(validateExternalUser({ email: "a@b.de", password: "x".repeat(12), teamId: "t", roleId: null })).toBe("roleMissing");
  expect(validateExternalUser({ email: "nope", password: "x".repeat(12), teamId: "t", roleId: "r" })).toBe("emailInvalid");
});
```
  Dialog test (jsdom; mock `../hooks`, Apollo `useApolloClient().query`, `TeamSelector` as a stub select): an existing email (query returns one item, of any type) shows the duplicate sentence and `createUser` is not called; a valid submit calls `createUser` with exactly the `externalUserInput` result.

- [ ] **Step 2: Run** `npx vitest run "app/(application)/users"` — Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** — Expected: PASS; `npm run check-messages`.
- [ ] **Step 5: Commit** `feat(companion): add external users with team and initial password`

### Task 10: Companion server page

**Files:**
- Create: `app/(application)/companion/layout.tsx` (pattern of `app/(application)/configuration/layout.tsx`), `app/(application)/companion/page.tsx`, `app/(application)/companion/components/companion-page.tsx`, `app/(application)/companion/components/companion-page.test.tsx`
- Modify: `components/shell/nav-config.ts:12-40` (import `Globe`), `:336-344` (new entry after `configuration`), `components/shell/nav-config.test.ts:60-88, 257-276` (table and administration count 6 → 7; "23 rows" comment → 24), `messages/*.json` (`navigation.companion`, `companion.*`)

**Interfaces:**
- Consumes: `useCompanionStatus`, `useReleasedArtifacts`, `externalArtifactUrl` (Task 5); `sharedArtifactsApi.update` (with `external_access`, Task 5); `guardRoute`; `PageShell`, `PageHeader`, `CopyField`, `ConfirmDialog`, `RelativeTime`, `StatusDot`.
- Produces:
  - `NavEntry { id: "companion", group: "administration", route: "/companion", i18nKey: "navigation.companion", icon: Globe, requires: "super_admin" }`
  - `CompanionPage(): JSX.Element` (client) — read-only apart from "Check connection" and "Off"; never renders or stores the key.

  Copy (`companion.*`): nav and title `Companion server`; description `Makes selected artifacts reachable outside your network.`
  - `not_configured`: heading `Not set up`; `A companion server makes selected artifacts reachable outside your network. Nothing else on this instance becomes visible.`; step 1 `Run on a public server:` + `./deploy.sh <hostname>` (copy); step 2 `Set on this instance (backend and frontend):` + `EXULU_COMPANION_HOST=<hostname>` / `EXULU_COMPANION_KEY=<key printed by deploy.sh>` (copy); step 3 `Restart, then` + button.
  - `unreachable`: heading `Not reachable · {host}`; `The companion server does not answer. Check that it is running and that {host} points to it.`
  - `no_tunnel`: heading `No tunnel · {host}`; `The companion server answers but cannot reach this instance. Check the tunnel container next to this instance.`
  - `connected`: `Connected · {host} · checked {time} · v{version}`.
  - Button `Check connection` (all four states) → `check()`.
  - Released list (shown whenever status is not `not_configured`): heading `Released externally ({count})`; row = name, `Team {name} ({users} users)` per team (ICU plural), `Copy URL` (`externalArtifactUrl(status.host, name)`), `Off`; footer `Only what is in this list is reachable from outside.`; empty `Nothing is released externally.`
  - Off confirm: title `Stop external release of {name}?`; description `The artifact stops being reachable on the companion server at once. Its sharing inside this instance stays as it is.`; confirm `Turn off` → `sharedArtifactsApi.update(name, { external_access: false })`, then `refetch()`; failure → toast with the backend text.
  - `entitlements.rbac !== true`: one line `External release requires the RBAC licence.`; load failure: `Could not load the companion status.` + retry.

- [ ] **Step 1: Write the failing tests.** `nav-config.test.ts`: `"companion"` follows `"configuration"` in the table; a super admin's administration group has 7 entries; a `users:write` account does not see it. `companion-page.test.tsx` (jsdom; mock the hooks and `@/lib/api/shared-artifacts`):

```ts
test.each([
  [{ state: "not_configured" }, "./deploy.sh <hostname>"],
  [{ state: "unreachable", host: "cockpit.example.com", checkedAt: "2026-12-02T09:14:00Z" }, "does not answer"],
  [{ state: "no_tunnel", host: "cockpit.example.com", version: "1.0", checkedAt: "2026-12-02T09:14:00Z" }, "cannot reach this instance"],
  [{ state: "connected", host: "cockpit.example.com", version: "1.0", checkedAt: "2026-12-02T09:14:00Z" }, "v1.0"],
])("state %j", (status, text) => { render(status); expect(screen.getByText(text, { exact: false })).toBeTruthy(); });
test("Check connection bypasses the cache", () => { /* click → check called once */ });
test("Off clears the flag and reloads the list", async () => {
  // confirm → update called with ("sea-cockpit-pch", { external_access: false }); refetch called
});
test("released row offers the external URL", () => { /* CopyField value https://cockpit.example.com/artifacts/sea-cockpit-pch */ });
```

- [ ] **Step 2: Run** `npx vitest run components/shell "app/(application)/companion"` — Expected: FAIL.
- [ ] **Step 3: Implement.** Follow the layout of the Configuration page (`PageShell` + `PageHeader`, cards per CLAUDE.md: status card, released card). `StatusDot` tone: connected success, unreachable/no_tunnel warning, not_configured neutral.
- [ ] **Step 4: Run** — Expected: PASS; `npm run check-messages`.
- [ ] **Step 5: Commit** `feat(companion): companion server admin page`

### Task 11: Whole-branch verification

**Files:** none new.

- [ ] **Step 1: Run** `npm test`, `npx tsc --noEmit`, `npm run lint`, `npm run check-messages`. Compare failures with `origin/main`; fix only what this branch caused, report the rest.
- [ ] **Step 2: Manual check against a local backend** (Part 1 running, `EXULU_COMPANION_HOST=cockpit.localtest.me`, key set on both sides, `AUTH_TRUST_HOST=true`; `*.localtest.me` resolves to 127.0.0.1): on `http://cockpit.localtest.me:3000` — `/chat` 404; an unreleased `/artifacts/<name>` 404 without a login redirect; a released one → `/login` with email + password only (`AUTH_MODE=otp` set to prove it); an internal account → "Incorrect email or password."; an external account in the granted team → the artifact page renders and `/artifacts/<name>/identity` answers `backendOrigin: "https://cockpit.localtest.me"` (the artifact's own `/graphql` calls fail locally without TLS and the companion; that end-to-end path is Part 3). In the IMP: switch on in the sharing dialog while status is not `connected` is disabled; Users → External lists the account; the Companion server page shows `unreachable` for a host that does not answer.
- [ ] **Step 3: Paste** the command output and the manual results into the PR description.

---

## Not in this plan

- The plaintext password `console.log` in `exulu/backend/src/graphql/mutations/index.ts:629,631,753,755,940,942` (see Open questions).
- The companion image, tunnel and deploy script (Part 3); this plan only fixes the frontend side of their contract (Global Constraints).
- An "External" badge in the artifact library list: the Companion server page is the one list of what is reachable (spec §2 anti-goal 3).
- Favicon and cover image on the companion login/artifact pages still point at `BACKEND` (`app/(authentication)/layout.tsx:63-64, 99`, `app/artifacts/layout.tsx:16`) and will not load from outside; cosmetic, left as is.

## Planner's calls

- Companion rules switch on for `Host` **or** `X-Forwarded-Host` (stricter-only); the existing public/internal decision stays on `Host` alone.
- The proxy matcher now includes `/api`; every non-companion host short-circuits API paths unchanged, so only the companion host gains API 404s (closes the unauthenticated `/api/config`, which hands out the internal backend URL).
- Every refused NextAuth action on the companion host is a 404, enforced in the route, not just hidden in the UI.
- A companion account must also hold for every row with the same email; the artifact page, identity and content routes re-check it per request (closes a cookie replayed from the internal host). No caching of the `/external` check.
- `backendOrigin` and the external URL come from configuration (`EXULU_COMPANION_HOST` server side, `status.host` in the UI), never from `window.location`.
- `external_access` is sent only when the form learned it (old backends and non-admin create flows unchanged); bulk changes can clear, never set, a release.
- The `"external"` team check is left to the backend; its 400 text is shown.
- External tab placed after Teams; it reuses `UserDetailPanel` for reset password, team change and delete instead of new row actions; the released column only for super admins (the endpoint is super-admin only).
- Initial password pre-filled by the existing generator, editable, at least 12 characters; an existing email of any type is refused to keep one account per email.
- German copy is written by the implementer ("du"), English is fixed by this plan.

## Open questions for Daniel

1. The backend logs every new or reset password in plaintext (`mutations/index.ts:629/631`, `753/755`, `940/942`). External users' initial passwords are set exactly through this path. Remove those lines as a small backend PR before release? (Recommended; not planned here because it is outside Part 2's scope.)
2. Part 3 must forward with `Host: <EXULU_COMPANION_HOST>` and `X-Forwarded-Proto: https`, and forward `/_next/static/*`, `/_next/image`, `/favicon.ico` besides the §6 paths. Is that acceptable as the contract for the companion image, or should the frontend instead trust a header the companion sets (it would then need to verify the key on page requests too)?
