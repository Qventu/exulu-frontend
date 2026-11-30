# WhatsApp Channel Frontend Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the WhatsApp channel its two screens: a section in the agent editor where an operator sets the channel up, and a public page where a signed-in customer links their WhatsApp number.

**Architecture:** Both screens are client components that call the backend's channel REST routes directly with the session JWT (`getToken()`), through one typed module `lib/api/whatsapp-channel.ts`. The channel is its own REST resource, so the editor section saves itself and is not part of the agent form's save bar. Three small backend additions come first, because the screens cannot be built well without them.

**Tech Stack:** Next.js 16 (app router), React 19, next-intl (client side only), shadcn/ui, vitest + @testing-library/react, `qrcode` (new dependency). Backend: Express 5, jest.

**Spec:** `exulu/backend/docs/superpowers/specs/2026-11-16-whatsapp-channel-design.md` (§5.5 Linking, §6 Frontend). Backend routes as built: `exulu/backend/src/exulu/channels/api.ts`. Operator page: `exulu/backend/mintlify-docs/self-hosting/whatsapp-channel.mdx`.

**Repos and branches:** Task 1 is in `exulu/backend`, branch `feature/whatsapp-channel-ui-api` from `develop`. Tasks 2–7 are in `exulu/frontend`, branch `feature/whatsapp-channel` from `main`. Each in its own worktree.

## Global Constraints

- Server components must not call `getTranslations` or anything from `next-intl/server`; all copy resolves in client components (see the comment in `app/public/agents/[id]/page.tsx`).
- Every user-visible string exists in both `messages/en.json` and `messages/de.json`, under `agents.editor.channels.*` (editor) and `publicAgents.whatsappLink.*` (link page). German uses "du".
- The access token and the app secret are write-only: never read back, never placed in component state after a successful save, never logged, never put in a URL. Inputs are `type="password"` with `autoComplete="off"`.
- The verify token is shown only in the dialog that follows creating the channel or rotating the token. It is not stored in `localStorage`, not logged.
- A link code is never logged and never placed in the page URL.
- No `dangerouslySetInnerHTML` for the QR code: render it as `<img src={dataUrl}>`.
- Backend calls go through `lib/api/whatsapp-channel.ts` only; components do not call `fetch` themselves.
- Design rules from `exulu/frontend/CLAUDE.md`: shadcn/ui components, the editor section follows the markup of `sections/guest-access.tsx` (`<section id=… className="scroll-mt-20 space-y-4">`, heading `text-lg font-medium`, body in `rounded-lg border p-4`).
- Backend: nothing in a response or a log line carries a secret, a full identity (phone number) or a code; follow the existing header comment of `api.ts`.
- New dependency pinned exactly: `qrcode@1.5.4` and `@types/qrcode@1.5.5` (dev).

## Review Focus

1. **The verify token dialog is closed before the token was copied.** The operator must be able to get a working token again: "Generate a new token" in the section, which invalidates the old one. Test in Task 6.
2. **Enabling is refused (409).** Each `reason` (`not_entitled`, `guest_access_off`, `guest_mode_not_regular`, `needs_credentials`, `invalid_config`, `link_url_not_configured`) shows its own sentence, the switch stays off, and unsaved field edits are kept. Test in Task 6.
3. **The link page is opened by someone not signed in, on a phone, from WhatsApp's in-app browser.** They are sent to sign-in and come back to the link page, not to the chat. The return target is an allowlisted keyword, never a URL from the query string. Tests in Task 3.
4. **The code expires while the page is open, or the tab slept.** The countdown is computed from a stored expiry timestamp, not from a decrementing counter; at zero the code and QR disappear and "Get a new code" is offered. Test in Task 5.
5. **A display number without digits** makes `waUrl` null. The page then shows the code with the instruction to send it to the number by hand, without button and QR. Test in Task 5.

---

### Task 1: Backend additions for the screens

**Files (in `exulu/backend`):**
- Modify: `src/exulu/channels/api.ts`
- Modify: `src/exulu/channels/api.test.ts`
- Modify: `mintlify-docs/self-hosting/whatsapp-channel.mdx` (routes list)

**Interfaces — Produces:**

- `POST /agents/:agentId/channels/whatsapp/verify-token` — admin gate as the other admin routes. 404 `{ detail: "Channel not found." }` without a channel row. Otherwise writes a new `verify_token` (`randomBytes(24).toString("base64url")`), bumps `updatedAt`, answers `{ verifyToken: string }`. The old token stops working at once.
- `GET /agents/:agentId/channels/whatsapp/links` — each link gains `userEmail: string | null`. It is the linked user's e-mail when the caller is `super_admin` or has `role.users` of `"read"` or `"write"`; otherwise `null`. One query for all users of the page (`whereIn("id", ids)`), not one per link.
- `GET /public-agents/:id/channels/whatsapp/links` — signed in (401 otherwise). Answers `{ available: boolean, links: { id, identityMasked, expires_at }[] }`. `available` is true exactly when `link-code` would get past its 404 checks (entitled, channel exists, enabled, config parses, `canEnableChannel(agent).ok`). `links` are the caller's own non-revoked links on this agent's channel, also when `available` is false, so unlinking stays reachable. An agent that does not exist: 404 `{ detail: "Not found." }`. Issues no code and touches no rate counter.

- [ ] **Step 1: Write the failing tests** in `api.test.ts`, using the file's existing `build`, `as`, `adminPath`, `channelRow` helpers:
  - `verify-token`: 401 unauthenticated; 403 for a user without write access; 404 without a channel; 200 returns a token different from the stored one, the row now holds it, `GET` of the channel never returns it; a second call returns a different token again.
  - links list: `userEmail` filled for a super admin; `null` for a caller with `role.agents: "write"` and `role.users: "none"`; the users table is queried once for three links.
  - customer links: 401 unauthenticated; `available: true` with the caller's link and without another user's link; `available: false` for a disabled channel, and the caller's link still listed; a revoked link is not listed; 404 for an unknown agent; the store (`getStore`) is not called.
- [ ] **Step 2: Run them, expect FAIL.** `npx jest src/exulu/channels/api.test.ts`
- [ ] **Step 3: Implement the three routes.** Factor the availability checks of `link-code` into one local function used by both customer routes, so they cannot drift.
- [ ] **Step 4: Run, expect PASS.** Run the file four times; it has a known intermittent failure in `a 2xx that is not JSON is not a success` that is not caused by this task — report it if seen, do not chase it.
- [ ] **Step 5: Add the three routes to the operator page** and commit: `feat(channels): verify token rotation, link owner e-mail, customer links route`.

---

### Task 2: API module

**Files:**
- Create: `lib/api/whatsapp-channel.ts`
- Test: `lib/api/whatsapp-channel.test.ts`

**Interfaces — Produces:**

```ts
export type ChannelLocale = "de" | "en";
export interface ChannelConfig {
  phoneNumberId: string; displayNumber: string;
  linkTtlDays: number; sessionIdleHours: number;
  locale: ChannelLocale; texts: Record<string, string>;
}
export interface ChannelView {
  id: string; agent: string; type: "whatsapp"; enabled: boolean;
  config: ChannelConfig; hasSecrets: boolean; needsCredentials: boolean; configInvalid: boolean;
}
export type CannotEnableReason = "guest_access_off" | "guest_mode_not_regular";
export interface ChannelState {
  channel: ChannelView | null; webhookUrl: string | null;
  canEnable: { ok: true } | { ok: false; reason: CannotEnableReason };
}
export interface ChannelLink {
  id: string; identityMasked: string; userId: string; userEmail: string | null;
  linked_at: string; expires_at: string; last_seen_at: string | null;
  state: "active" | "expired" | "revoked";
}
export interface CustomerLink { id: string; identityMasked: string; expires_at: string }
export interface LinkCode { code: string; expiresInSeconds: number; waUrl: string | null; links: CustomerLink[] }

/** A non-2xx answer. `reason` is set on 409, `field` on 400. */
export class ChannelApiError extends Error {
  status: number; reason?: string; field?: string;
}

export const whatsappChannelApi: {
  get(agentId: string): Promise<ChannelState>;
  save(agentId: string, body: {
    enabled?: boolean;
    config?: Partial<ChannelConfig>;
    secrets?: { accessToken?: string; appSecret?: string };
  }): Promise<{ channel: ChannelView; verifyToken?: string }>;
  test(agentId: string): Promise<{ ok: boolean; detail: string }>;
  rotateVerifyToken(agentId: string): Promise<{ verifyToken: string }>;
  links(agentId: string): Promise<ChannelLink[]>;
  revokeLink(agentId: string, linkId: string): Promise<void>;
  customerLinks(agentId: string): Promise<{ available: boolean; links: CustomerLink[] }>;
  issueCode(agentId: string): Promise<LinkCode>;
  unlink(agentId: string, linkId: string): Promise<void>;
};
```

Verify the `state` values against `linkState` in `exulu/backend/src/exulu/channels/links.ts` and use the backend's exact strings.

The existing `request()` in `lib/api/client.ts` throws a plain `Error` and drops status and `reason`, which this feature needs. Write a local `call()` that uses `getUris()` and `getToken()` from `client.ts` and throws `ChannelApiError`. Do not change `request()`.

- [ ] **Step 1: Write the failing tests.** Mock `@/lib/api/client` (`getUris` → `{ base: "https://b.example" }`, `getToken` → `"jwt"`) and `global.fetch`.
  - `get` calls `GET https://b.example/agents/a%2F1/channels/whatsapp` for agent id `a/1`, with `Authorization: Bearer jwt`.
  - `save` sends `PUT` with exactly the given body as JSON.
  - a 409 `{ detail: "x", reason: "needs_credentials" }` rejects with `ChannelApiError` where `status === 409`, `reason === "needs_credentials"`, `message === "x"`.
  - a 400 `{ detail: "d", field: "config.linkTtlDays" }` carries `field`.
  - a non-JSON 502 rejects with `status === 502` and a non-empty message.
  - `revokeLink` and `unlink` resolve on 204 without reading a body.
  - no token (`getToken` → `undefined`) rejects with `status === 401` and does not call `fetch`.
- [ ] **Step 2: Run, expect FAIL.** `npx vitest run lib/api/whatsapp-channel.test.ts`
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run, expect PASS.**
- [ ] **Step 5: Commit** `feat(channels): API module for the WhatsApp channel routes`.

---

### Task 3: Sign-in that returns to the link page

**Files:**
- Create: `lib/public-agents/auth-destination.ts`
- Test: `lib/public-agents/auth-destination.test.ts`
- Modify: `app/public/agents/[id]/auth/page.tsx`
- Modify: `lib/host-routing.test.ts`

**Interfaces — Produces:**

```ts
/** The only return targets the public sign-in page accepts. */
export type AuthNext = "whatsapp-link";
/** Where sign-in on agent `id` leads: the link page for next="whatsapp-link", the agent page for anything else. */
export function authDestination(id: string, next: string | string[] | undefined): string;
/** The sign-in URL that returns to the link page. */
export function linkPageAuthUrl(id: string): string; // /public/agents/<id>/auth?next=whatsapp-link
export function linkPagePath(id: string): string;    // /public/agents/<id>/link/whatsapp
```

- [ ] **Step 1: Write the failing tests.**
  - `authDestination("a b", "whatsapp-link")` → `/public/agents/a%20b/link/whatsapp`.
  - `authDestination("x", undefined)`, `("x", "")`, `("x", "https://evil.example")`, `("x", "//evil.example")`, `("x", "/login")`, `("x", ["whatsapp-link", "y"])` → `/public/agents/x` each.
  - `linkPageAuthUrl("x")` → `/public/agents/x/auth?next=whatsapp-link`.
  - In `lib/host-routing.test.ts`, add `"/public/agents/abc/link/whatsapp"` to the `it.each` list "keeps %s reachable" on the public host.
- [ ] **Step 2: Run, expect FAIL** (the host-routing case should already pass; it pins the behaviour).
- [ ] **Step 3: Implement the helper and use it in `auth/page.tsx`:** read `searchParams` (`Promise<{ next?: string | string[] }>`), compute `destination = authDestination(id, next)`, use it for the already-signed-in redirect and for `<PublicAuth destination=…>`. The redirect for non-`regular` agents stays the agent page.
- [ ] **Step 4: Run, expect PASS.**
- [ ] **Step 5: Commit** `feat(public-agents): sign-in can return to the WhatsApp link page`.

---

### Task 4: Link page — server part and view model

**Files:**
- Create: `app/public/agents/[id]/link/whatsapp/page.tsx`
- Create: `app/public/agents/[id]/link/whatsapp/link-model.ts`
- Test: `app/public/agents/[id]/link/whatsapp/link-model.test.ts`
- Modify: `messages/en.json`, `messages/de.json` (`publicAgents.whatsappLink.*`)

**Interfaces — Consumes:** `linkPageAuthUrl` (Task 3), types from Task 2.

**Interfaces — Produces:**

```ts
// link-model.ts — no React, no fetch
export type LinkView =
  | { kind: "loading" }
  | { kind: "unavailable" }            // channel off / not there
  | { kind: "noAccess" }               // 403
  | { kind: "ready"; links: CustomerLink[]; notice?: "rateLimited" | "tryLater" | "failed" }
  | { kind: "code"; links: CustomerLink[]; code: string; waUrl: string | null; expiresAt: number };

/** ms timestamp at which a code issued at `now` expires. */
export function expiryFrom(now: number, expiresInSeconds: number): number;
/** Whole seconds left, never negative. */
export function secondsLeft(expiresAt: number, now: number): number;
/** "9:05" */
export function formatCountdown(seconds: number): string;
/** The view after an API error from issueCode / customerLinks. */
export function viewForError(error: unknown, links: CustomerLink[]): LinkView;
/** "XXXX-XXXX" → "XXXX XXXX" for reading aloud; unknown shapes unchanged. */
export function spacedCode(code: string): string;
```

`viewForError`: `ChannelApiError` status 404 → `unavailable`; 403 → `noAccess`; 429 → `ready` with `rateLimited`; 503 → `ready` with `tryLater`; anything else → `ready` with `failed`.

`page.tsx` (server component, `export const dynamic = "force-dynamic"`): load `fetchPublicAgentMeta(id)`; `notfound` → `<PublicNote kind="notFound" />`, `null` → `<PublicNote kind="misconfigured" />`; `meta.guest_auth_mode !== "regular"` → `<PublicNote kind="notFound" />`; no session (`getServerSession(await getAuthOptions())`) → `redirect(linkPageAuthUrl(id))`; otherwise render `<WhatsAppLinkScreen agentId={id} agentName={meta.name} />` (Task 5). Model it on `app/public/agents/[id]/auth/page.tsx`.

Copy, English (German equivalents in `de.json`): title "Connect WhatsApp", intro "Link your WhatsApp number to chat with {agent} on WhatsApp.", getCode "Show my code", newCode "Get a new code", step1 "Send this code to {agent} on WhatsApp:", openWhatsapp "Open WhatsApp", scanHint "On a computer? Scan this with your phone.", manualHint "Send the code as a WhatsApp message to the number of {agent}.", expiresIn "Valid for {time}", expired "This code has expired.", linkedTitle "Linked numbers", linkedEmpty "No number linked yet.", validUntil "valid until {date}", unlink "Unlink", unlinkConfirm "Unlink {number}?", unlinked "Number unlinked.", unavailable title/description "WhatsApp is not available for this assistant." , noAccess "Your account has no access to this assistant.", rateLimited "Too many codes requested. Try again in a few minutes.", tryLater "Linking is temporarily unavailable. Try again shortly.", failed "That did not work. Try again.", backToChat "Back to the chat", safety "Only send the code yourself. Whoever sends it is linked to your account."

- [ ] **Step 1: Write the failing tests** for `link-model.ts`: `expiryFrom(1000, 600) === 601000`; `secondsLeft(601000, 1000) === 600`, `secondsLeft(1000, 5000) === 0`, `secondsLeft(1999, 1000) === 0`; `formatCountdown(545) === "9:05"`, `(0) === "0:00"`, `(600) === "10:00"`; `spacedCode("AB12-CD34") === "AB12 CD34"`, `spacedCode("x") === "x"`; `viewForError` for each status above and for a plain `Error`, each keeping the given links.
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement `link-model.ts`, add the messages, write `page.tsx`.**
- [ ] **Step 4: Run, expect PASS**; also run the repo's message parity test if one exists (`npx vitest run messages` / search for a test reading both `messages/*.json`).
- [ ] **Step 5: Commit** `feat(public-agents): WhatsApp link page, server part and view model`.

---

### Task 5: Link page — screen

**Files:**
- Create: `app/public/agents/[id]/link/whatsapp/whatsapp-link-screen.tsx`
- Test: `app/public/agents/[id]/link/whatsapp/whatsapp-link-screen.test.tsx`
- Modify: `package.json`, lockfile (`qrcode`, `@types/qrcode`)

**Interfaces — Consumes:** `whatsappChannelApi.customerLinks / issueCode / unlink` (Task 2), `link-model.ts` (Task 4).

**Interfaces — Produces:** `export function WhatsAppLinkScreen(props: { agentId: string; agentName: string }): JSX.Element` — a `"use client"` component wrapped in `SessionProvider` from `next-auth/react` (needed by `getToken()`, see `public-apollo-provider.tsx`).

Behaviour:
- On mount: `customerLinks(agentId)`. `available: false` with no links → `unavailable`; `available: false` with links → `ready` without the code button and with the unavailable sentence above the list; `available: true` → `ready`.
- "Show my code": `issueCode`, then view `code` with `expiresAt = expiryFrom(Date.now(), expiresInSeconds)`; the button is disabled while the request runs, so a double click issues one code.
- In `code`: the code large and selectable in `font-mono` (`spacedCode` for `aria-label`), a copy button, "Open WhatsApp" as `<a href={waUrl} target="_blank" rel="noopener noreferrer">` and the QR image of `waUrl` (`QRCode.toDataURL(waUrl, { margin: 1, width: 220 })`) when `waUrl` is set; `manualHint` instead when it is null. The safety sentence below.
- Countdown: a one-second interval recomputing `secondsLeft(expiresAt, Date.now())`; at 0 the view becomes `ready` with the `expired` sentence and "Get a new code". Recompute on `visibilitychange` too.
- Linked numbers: masked number, "valid until" date via `Intl.DateTimeFormat(locale, { dateStyle: "medium" })`, "Unlink" with an `AlertDialog` confirmation; after success remove the row and toast.
- A link back to `/public/agents/<id>`.
- Layout: centered column, `max-w-md`, usable at 360 px width; the agent name in the heading. Use `Card`, `Button`, `AlertDialog`, `Alert` from `components/ui`.

- [ ] **Step 1: Install** `npm install --save-exact qrcode@1.5.4 && npm install --save-exact --save-dev @types/qrcode@1.5.5`.
- [ ] **Step 2: Write the failing tests.** Mock `@/lib/api/whatsapp-channel`, `qrcode` (`toDataURL` → `"data:image/png;base64,QR"`) and `next-auth/react` (`SessionProvider` passes children through). Render inside `NextIntlClientProvider` with the English messages. Use `vi.useFakeTimers()` for the countdown.
  - unavailable: `customerLinks` → `{ available: false, links: [] }` shows the unavailable text and no code button.
  - ready → code: click "Show my code" with `issueCode` → `{ code: "AB12-CD34", expiresInSeconds: 600, waUrl: "https://wa.me/49123?text=AB12-CD34", links: [] }` shows `AB12-CD34`, a link with that `href`, an `img` with the mocked data URL, and "Valid for 10:00".
  - no `waUrl`: the code and the manual hint are shown; no link to `wa.me`, no `img`.
  - expiry: advance 600 s → the code is gone, "This code has expired." and "Get a new code" are shown.
  - double click: two fast clicks call `issueCode` once.
  - 429 from `issueCode` (`new ChannelApiError` with status 429) shows the rate-limit sentence and keeps the list.
  - unlink: confirm in the dialog → `unlink("agent-1", "l1")` called, the row disappears.
  - the rendered document never contains the code inside an `href` other than the `wa.me` link, and `window.location.href` is unchanged after issuing.
- [ ] **Step 3: Run, expect FAIL.**
- [ ] **Step 4: Implement.**
- [ ] **Step 5: Run, expect PASS**, plus `npx tsc --noEmit` and `npx eslint app/public/agents/[id]/link`.
- [ ] **Step 6: Commit** `feat(public-agents): WhatsApp link screen with code, QR and linked numbers`.

---

### Task 6: Editor section

**Files:**
- Create: `app/(application)/agents/edit/[id]/sections/channels.tsx`
- Create: `app/(application)/agents/edit/[id]/sections/channels-model.ts`
- Test: `app/(application)/agents/edit/[id]/sections/channels-model.test.ts`
- Test: `app/(application)/agents/edit/[id]/sections/channels.test.tsx`
- Modify: `app/(application)/agents/edit/[id]/components/editor-view.tsx`
- Modify: `messages/en.json`, `messages/de.json` (`agents.editor.sections.channels`, `agents.editor.channels.*`)

**Interfaces — Consumes:** Task 2's module; `EditorSectionProps` (`sections/types.ts`); `ConfigContext` (`components/shell/config-context`) for `entitlements`; `editor.guest` and `editor.dirty` from `useAgentEditor`.

**Interfaces — Produces:**

```ts
// channels-model.ts — no React
export interface ChannelForm {
  phoneNumberId: string; displayNumber: string;
  linkTtlDays: string; sessionIdleHours: string; locale: ChannelLocale;
  accessToken: string; appSecret: string;      // empty = leave unchanged
}
export function formFrom(channel: ChannelView | null): ChannelForm;      // defaults: 7, 8, "de"; secrets ""
/** Field → message key for every invalid field; empty object when valid. */
export function validate(form: ChannelForm, channel: ChannelView | null): Partial<Record<keyof ChannelForm, string>>;
/** The PUT body for a save: config always, secrets only the non-empty ones. */
export function saveBody(form: ChannelForm): { config: Partial<ChannelConfig>; secrets?: { accessToken?: string; appSecret?: string } };
/** Message key under agents.editor.channels.cannotEnable for a 409 reason; "unknown" otherwise. */
export function enableRefusalKey(reason: string | undefined): string;
/** Why the section is locked, from the SAVED agent and the entitlements; null when usable. */
export function lockReason(args: { entitled: boolean; canEnable: ChannelState["canEnable"] | null }): "notEntitled" | CannotEnableReason | null;
// channels.tsx
export function ChannelsSection(props: EditorSectionProps): JSX.Element;
```

Validation rules (mirror `parseChannelConfig` and `PHONE_NUMBER_ID_RE` in the backend): `phoneNumberId` required, digits only, at most 32; `displayNumber` required and must contain at least one digit; `linkTtlDays` integer 1–365; `sessionIdleHours` integer 1–168; `accessToken` and `appSecret` both required when the channel has no stored secrets (`!channel?.hasSecrets`), optional otherwise.

Section behaviour:
- Mounted in `editor-view.tsx` directly after `GuestAccessSection`; `"channels"` added to `ALL_SECTION_IDS` after `"guest-access"`. When `config.entitlements?.channels` is not true the section and its nav entry are omitted (same pattern as `safety` / `AGENT_FIREWALL_SUPPORTED`, but decided at render time from the context). Verify first that the application's `ConfigContext` carries `entitlements`; if it does not, load them the way `lib/api/config.ts` exposes them and say so in the report.
- Loads `whatsappChannelApi.get(agent.id)` on mount; a load error shows an inline `Alert` with a retry button.
- Locked state: when `canEnable.ok` is false, the fields are disabled and an `Alert` explains which guest access setting is needed, pointing to the section above. `canEnable` describes the saved agent: when `editor.dirty` is true, add the sentence "Save the agent first; this reflects the saved settings."
- Fields: phone number ID, display number, access token, app secret (placeholder "Stored — leave empty to keep" when `hasSecrets`), link lifetime (days), session idle time (hours), reply language (German / English). Reply text overrides (`config.texts`) are not edited here and must be preserved: `saveBody` does not send `texts`, and the backend keeps what is stored only if `config` is sent whole — check `parseChannelConfig`; if a missing `texts` resets them, send the loaded `channel.config.texts` back unchanged and pin it with a test.
- "Save channel" button: `validate`, then `save(agent.id, saveBody(form))`. On success clear both secret inputs, reload state, toast. A 400 with `field` marks that field. If the answer carries `verifyToken`, open the token dialog.
- Token dialog (`Dialog`): the token in a read-only mono input with a copy button, the sentence "Copy it now. It is shown only this once.", and where it goes at Meta. Closing needs the explicit "I have copied it" button.
- "Generate a new token" (`AlertDialog` confirmation naming the consequence: Meta's webhook check fails until the new token is entered there) → `rotateVerifyToken` → the same token dialog.
- Webhook URL: read-only input with copy; when `webhookUrl` is null, an `Alert`: "The server has no public address configured (BACKEND)."
- Meta steps, as a numbered list: enter callback URL and verify token in the app's WhatsApp webhook settings; subscribe `messages` and `user_id_update`; and the order note "Switch the channel on first, then verify at Meta."
- "Test connection": `test(agent.id)`, result inline (green check with `detail`, or red with `detail`); disabled without a saved channel.
- Enable switch: `save(agent.id, { enabled })` on its own. A 409 leaves the switch off and shows `t("cannotEnable." + enableRefusalKey(reason))`; form fields keep their unsaved values. Disabled while there are unsaved field changes, with the hint "Save the channel first."
- Linked numbers: table with masked number, user (`userEmail`, or "—" when null), linked, valid until, last seen, state badge; "Revoke" with `AlertDialog`; empty state "No number linked yet." Loaded with the section and after a revoke.

Copy lives under `agents.editor.channels.*`; write English and German for every label, hint, error and the six `cannotEnable.*` sentences plus `cannotEnable.unknown`. Section title "WhatsApp", description "Let customers with an account chat with this agent on WhatsApp."

- [ ] **Step 1: Write the failing model tests:** `formFrom(null)` gives `"7"`, `"8"`, `"de"` and empty secrets; `formFrom(channel)` never contains a secret; `validate` flags each rule above (including `phoneNumberId: "12a"`, `linkTtlDays: "0"`, `"366"`, `"1.5"`, `sessionIdleHours: "169"`, missing secrets on a new channel, and no secret error when `hasSecrets`); `saveBody` omits `secrets` when both are empty and sends only the filled one otherwise, numbers as numbers; `enableRefusalKey` maps all six reasons and returns `"unknown"` for `undefined` and `"x"`; `lockReason` returns `"notEntitled"` before anything else.
- [ ] **Step 2: Write the failing component tests** (mock Task 2's module; render with `NextIntlClientProvider` and a `ConfigContext` value with `entitlements: { channels: true }`; a minimal `editor` stub with `guest` and `dirty`):
  - a new channel: saving with valid fields calls `save` with the config and both secrets, then shows the token dialog with the returned token; after "I have copied it" the token is nowhere in the document and both secret inputs are empty.
  - an existing channel with `hasSecrets`: saving with empty secret inputs sends no `secrets` key.
  - enabling refused: `save` rejects with status 409 `reason: "needs_credentials"` → the switch is unchecked, the matching sentence is shown, a value typed into "display number" beforehand is still there.
  - rotate: confirm → `rotateVerifyToken` called → the dialog shows the new token.
  - locked: `canEnable: { ok: false, reason: "guest_mode_not_regular" }` disables the inputs and shows the explanation; with `editor.dirty` true the "save the agent first" sentence appears.
  - test connection: `{ ok: false, detail: "Invalid OAuth access token" }` is shown as an error.
  - revoke: confirm → `revokeLink` called, list reloaded.
  - no entitlement: `ChannelsSection` renders nothing and calls no API.
- [ ] **Step 3: Run, expect FAIL.**
- [ ] **Step 4: Implement model, section, messages, and the wiring in `editor-view.tsx`.**
- [ ] **Step 5: Run, expect PASS**, plus `npx tsc --noEmit` and `npx eslint "app/(application)/agents/edit"`.
- [ ] **Step 6: Commit** `feat(agents): WhatsApp channel section in the agent editor`.

---

### Task 7: Whole-feature check

**Files:**
- Modify: `design/pages/agents.md` (one entry for the new section, in the file's existing format)

- [ ] **Step 1: Run the full suite** `npm test` and `npx tsc --noEmit` and `npm run lint`. Compare failures with `main` (two project-files tests were red on `main` before this branch); report every failure, fix only those this branch caused.
- [ ] **Step 2: Check both message files have the same key set** under `agents.editor.channels` and `publicAgents.whatsappLink` (a short node script; no missing and no extra keys).
- [ ] **Step 3: Search the branch diff** for `console.log`, for the words `accessToken`/`appSecret`/`verifyToken` outside the API module, the section, its model and their tests, and for `dangerouslySetInnerHTML`. Report what is found.
- [ ] **Step 4: Add the design doc entry and commit** `docs(agents): WhatsApp channel section`.

## Not in this plan

- An entry point to the link page from the public chat (a menu item "Connect WhatsApp"). The page is reached from the link the bot sends.
- Editing the reply text overrides (`config.texts`).
- Deleting a channel (the backend has no route for it; disabling is the off switch).
- Running against a real backend and a Meta test number: that is the manual end-to-end pass after both branches are deployed to the test environment.
