# Artifacts List Declutter Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make `/artifacts` scannable for its main job, opening an artifact: one-line rows, four data columns, secondary actions in the "…" menu.

**Architecture:** Same table and data flow. The row (`artifact-row.tsx`) loses its chips, second line and three columns; the row detail (already complete) becomes the home of everything that left. The sort menu leaves the table and becomes a toolbar control. A pure helper cleans fallback titles.

**Tech Stack:** Next.js 16 / React 19, Tailwind 3, shadcn/ui, next-intl (`messages/en.json`, `messages/de.json`, namespace `artifacts`), Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-16-artifacts-list-declutter-design.md`

## Global Constraints

- Frontend only; no backend or query change.
- Work on branch `feature/artifacts-list-declutter` in a git worktree (the checkout is shared with another session). Stage by explicit path, never `git add -A`.
- Node 22.18 via nvm.
- All paths below are relative to `app/(application)/artifacts/` unless they start with `messages/` or `docs/`.
- Test command: `npx vitest run "app/(application)/artifacts"` (from the repo root). Known unrelated baseline failures (nav-config test, entity-types lint) do not block.
- Nothing is removed from the product: whatever leaves the row stays in the row detail or the "…" menu.
- Every icon-only control keeps an accessible name; touch targets stay ≥ 44px below `md`.
- Icons come from `@/components/icons`; transitions ≤ 200 ms, `ease-in-out`.
- Reuse existing i18n keys (`showDetails`, `hideDetails`, `linkAgent`, `manageAgents`, `sortMenu`, `download`, `columnModified`, `columnLastOpened`, `accessPublic`, `accessPassword`, `accessLogin`). Add a key only where none fits, in both `en.json` and `de.json`.

## Review Focus

1. A slug that is nothing but a UUID plus `.html` → the title must not become empty (Task 1 test).
2. A very long title next to an agent chip and an "Expired" badge → the title truncates, the chip and badge stay fully visible, the row stays one line (Task 2 test asserts `truncate` on the link and `shrink-0` on the badges; browser check in Task 5).
3. An app with three bound agents → first agent's chip plus `+2`, not three chips (Task 2 test).
4. Legacy backend (no usage data) → the date column is "Last modified", and the sort menu offers neither "Last opened" nor "Opens" (Task 2 and Task 3 tests).
5. List sorted by a column that is no longer visible (type, modified, opens) → the toolbar sort control names the active key and direction, so the order is explained (Task 3 test).

---

### Task 1: Clean fallback titles

**Files:**
- Modify: `items.ts` (`fromOverview`, `fromLegacyRow`)
- Create: `items.test.ts`

**Interfaces:**
- Produces: `export function fallbackTitle(name: string): string` in `items.ts`. `displayTitle` becomes `title ?? fallbackTitle(row.name)` (overview) and `fallbackTitle(row.name)` (legacy).

- [ ] **Step 1: Write the failing tests** in `items.test.ts`

```ts
import { describe, expect, it } from "vitest";
import { fallbackTitle } from "./items";

describe("fallbackTitle", () => {
  it("drops a leading UUID and its separator", () => {
    expect(fallbackTitle("7139e339-8a29-4689-bc42-2aae9b2baa62-open_pulse_pitch")).toBe("open_pulse_pitch");
    expect(fallbackTitle("7139E339-8A29-4689-BC42-2AAE9B2BAA62_pitch")).toBe("pitch");
  });
  it("drops a trailing .html or .htm, and nothing else", () => {
    expect(fallbackTitle("ai.open-kunden.explainer.html")).toBe("ai.open-kunden.explainer");
    expect(fallbackTitle("guide.HTM")).toBe("guide");
    expect(fallbackTitle("report.pdf")).toBe("report.pdf");
  });
  it("leaves an ordinary slug alone", () => {
    expect(fallbackTitle("mission-aufzug-dashboard")).toBe("mission-aufzug-dashboard");
  });
  it("never returns an empty title", () => {
    expect(fallbackTitle("7139e339-8a29-4689-bc42-2aae9b2baa62.html")).toBe("7139e339-8a29-4689-bc42-2aae9b2baa62");
    expect(fallbackTitle(".html")).toBe(".html");
  });
});
```

- [ ] **Step 2: Run** `npx vitest run "app/(application)/artifacts/items.test.ts"` — expected: FAIL, `fallbackTitle` is not exported.

- [ ] **Step 3: Implement `fallbackTitle`** and use it in both mappers. UUID prefix pattern: `/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[-_]+/i`; extension pattern: `/\.html?$/i`. Strip the extension first, then the prefix; if a strip would leave an empty string, skip that strip. A stored `title` is never passed through it. `searchText` already includes `item.name`, so search keeps matching the full slug — do not change it.

- [ ] **Step 4: Run** `npx vitest run "app/(application)/artifacts"` — expected: `items.test.ts` and `hooks.test.tsx` PASS (their fixture slugs are unaffected).

- [ ] **Step 5: Commit**

```bash
git add "app/(application)/artifacts/items.ts" "app/(application)/artifacts/items.test.ts"
git commit -m "feat(artifacts): hide UUID prefixes and .html in fallback titles"
```

---

### Task 2: One-line rows, four data columns, actions in the menu

**Files:**
- Modify: `components/artifact-row.tsx`, `components/row-menu.tsx`, `components/artifact-table.tsx`, `components/artifact-table.css`
- Test: `components/artifact-table.test.tsx`

**Interfaces:**
- Consumes: nothing new.
- Produces:
  - `ArtifactRowMenuProps` gains `detailsOpen: boolean`, `onToggleDetails: () => void`, `onAgents?: () => void` (omitted when linking is not allowed), `agentsLinked: boolean`.
  - `ArtifactTable` no longer renders the `.compact-sort` bar (Task 3 gives it a new home); its props are unchanged.
  - Column count: `columns = 7` for both legacy and non-legacy.
  - `MAX_ROW_TAGS` export is removed.

**What the row is after this task** (spec section "Row"):

| Cell | Content |
|---|---|
| select | checkbox (unchanged, `md+`) |
| star | `FavoriteToggle` (unchanged) |
| name | kind icon; title `Link` with `truncate` and `title={displayTitle}`; then, each `shrink-0`: "Drop to replace" badge while dragging, "Expired" badge, first bound agent as outline chip (`max-w-40`, name truncated) and `+n` for further agents (apps only) |
| owner | `owner`, truncated (class `library-owner`, `w-32`) |
| date | non-legacy: `RelativeTime` of `lastOpenedAt` or `neverOpened`; legacy: `formatDate(updatedAt)` (class `library-date`, `w-32`) |
| access | icon only (Globe / Lock / Users, `size-4`, muted) with `title` = access label and an `sr-only` label (class `library-access`, `w-14`, centered) |
| actions | templates only: icon button Download (`aria-label` "`download`: title"); then the "…" menu (`w-24`) |

Removed from the row: versions chip, tag chips and `+n` tags, the second line (`secondLine`, inline type, inline access, stale note), the "Link agent / Manage agents" button, the template text buttons, the Type / Modified / Opens cells, the copy-link icon and the chevron. `RowDetail` is unchanged — it already shows all of these.

**Header:** sortable headers for name (`title`), owner (`owner`), and date (`lastOpenedAt`, or `updatedAt` with label `columnModified` on legacy). Access header: `sr-only` label only.

**Menu:** first group gains, as its first item, `showDetails` / `hideDetails` by `detailsOpen` (icon `ChevronDown`). The manage group gains, after "Sharing", `manageAgents` / `linkAgent` by `agentsLinked` (icon `Link2`), rendered only when `onAgents` is passed. The row passes `onAgents` only under today's `canLink` rule.

**CSS (`artifact-table.css`):** replace the rules with: `library-date` hidden below `44rem`, `library-owner` below `36rem`, `library-access` below `30rem`, `library-symbol` below `24rem`. Delete the `library-type`, `library-tags`, `library-template`, `library-inline-*`, `library-usage` and `compact-sort` rules. Keep the 44px mobile rule for `.library-actions button`.

- [ ] **Step 1: Rewrite the affected tests** in `components/artifact-table.test.tsx`. Keep the `sections`, `opening` (click/keyboard), `drag-and-drop replace` and `selection` blocks as they are except where they click the chevron — open the detail through the menu instead (`userEvent`: open "More actions", choose "Show details"). Replace the others with:

  - `sorting › exposes the sort on the three visible headers`: `columnheader`s with `aria-sort` exist for name, owner, last opened; none for type, modified, opens; clicking owner calls `onSort("owner")`.
  - `sorting › shows Last modified instead of Last opened on a legacy backend`: with `legacy`, a "Last modified" header exists, "Last opened" does not, and clicking it calls `onSort("updatedAt")`.
  - `row contents › keeps the row to title, state and the bound agent`: for an item with description, 4 tags, `versionCount: 2`, stale: the row (not the detail) contains none of the description, the tags, the version count button, the stale text; the title link has class `truncate`.
  - `row contents › shows the first bound agent and counts the rest`: an app with 3 `agentSlots` → first agent name and `+2` in the row.
  - `row contents › shows access as a labelled icon`: the row has no visible access `Badge`; the cell exposes the access label via `title` and `sr-only` text.
  - `row contents › shows the owner by name and the viewer as You` (the "who changed it last" assertion moves to the detail).
  - `menu › unfolds the detail from the menu and folds it again`: "Show details" → the detail row (`[data-artifact-detail]`) appears with tags, versions, file name, usage; the menu item now reads "Hide details".
  - `menu › offers agent linking only to managers of login-required apps`: `linkAgent` item present for a manageable `regular` `.html` item and calls `onAgents`; reads `manageAgents` when slots exist; absent for password/public/non-html/archived/expired/not-manageable items.
  - `templates › offers Download as an icon in the row and Replace file in the menu`: a button named "Download: <title>" calls `onDownload`; no "Replace file" button in the row; the menu item exists for managers.

- [ ] **Step 2: Run** `npx vitest run "app/(application)/artifacts/components/artifact-table.test.tsx"` — expected: the new tests FAIL.

- [ ] **Step 3: Implement** the row, menu, table header and CSS as specified above. Update the file comments of `artifact-row.tsx` and `artifact-table.tsx` to describe the new row. Remove imports that become unused.

- [ ] **Step 4: Run** `npx vitest run "app/(application)/artifacts"` and `npx eslint "app/(application)/artifacts"` and `npx tsc --noEmit` — expected: artifacts tests PASS except assertions in `artifacts-client.test.tsx` that rely on tag chips in rows or usage columns; fix those there by opening the row detail first (tag filter test) and by asserting the legacy date header (legacy test). No new lint or type errors.

- [ ] **Step 5: Commit**

```bash
git add "app/(application)/artifacts/components/artifact-row.tsx" "app/(application)/artifacts/components/row-menu.tsx" "app/(application)/artifacts/components/artifact-table.tsx" "app/(application)/artifacts/components/artifact-table.css" "app/(application)/artifacts/components/artifact-table.test.tsx" "app/(application)/artifacts/artifacts-client.test.tsx"
git commit -m "feat(artifacts): one-line rows with secondary actions in the menu"
```

---

### Task 3: Sort control in the toolbar

**Files:**
- Create: `components/sort-menu.tsx`
- Modify: `artifacts-client.tsx` (toolbar, next to "Group by")
- Test: `artifacts-client.test.tsx`

**Interfaces:**
- Consumes: `SortKey`, `SortState`, `SORT_KEYS` from `artifact-view.ts`; `view.sort`, `view.toggleSort` from `useArtifactView`.
- Produces: `export function ArtifactSortMenu(props: { sort: SortState; onSort: (key: SortKey) => void; legacy: boolean }): JSX.Element`.

Behaviour: an outline `Button` (`h-9`, same height as the Group-by trigger) labelled `sortMenu`, followed by the active key's column label and `↑`/`↓` when a sort is set; a `DropdownMenu` listing all `SORT_KEYS` with the labels the table used (`columnName`, `columnType`, `columnOwner`, `columnModified`, `columnLastOpened`, `columnOpens`), the active one marked with its arrow; on `legacy`, `lastOpenedAt` and `opens` are left out. Selecting calls `onSort(key)` (the existing asc → desc → none cycle). It sits to the left of the "Group by" label in the same flex row, `gap-2`.

- [ ] **Step 1: Write the failing tests** in `artifacts-client.test.tsx` (library block):

  - `sorts by a column that has no header, and says so`: open "Sort by", choose "Opens (30 d)" → the trigger shows the opens label with `↑`, and the rows are in ascending opens order.
  - extend `hides what an older backend cannot do…`: the sort menu lists neither "Last opened" nor "Opens".

- [ ] **Step 2: Run** `npx vitest run "app/(application)/artifacts/artifacts-client.test.tsx"` — expected: FAIL, no "Sort by" control.

- [ ] **Step 3: Implement** `ArtifactSortMenu` and place it in the toolbar.

- [ ] **Step 4: Run** `npx vitest run "app/(application)/artifacts"` — expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add "app/(application)/artifacts/components/sort-menu.tsx" "app/(application)/artifacts/artifacts-client.tsx" "app/(application)/artifacts/artifacts-client.test.tsx"
git commit -m "feat(artifacts): move sorting into the toolbar"
```

---

### Task 4: Lower favourite cards

**Files:**
- Modify: `components/favourite-cards.tsx`, `components/artifact-preview.tsx`
- Test: `components/artifact-preview.test.tsx`, `artifacts-client.test.tsx` (existing favourites block must stay green)

**Interfaces:** none change.

- [ ] **Step 1: Adjust the test** in `artifact-preview.test.tsx`: the preview container has class `aspect-[16/7]` (replace any assertion on `aspect-[16/10]`; add the assertion if none exists).

- [ ] **Step 2: Run** `npx vitest run "app/(application)/artifacts/components/artifact-preview.test.tsx"` — expected: FAIL.

- [ ] **Step 3: Implement.** `artifact-preview.tsx`: `aspect-[16/10]` → `aspect-[16/7]`; image previews get `object-top` so the crop keeps the top of the page; the HTML preview must stay top-aligned (it shows the top of the page today — keep that, only the visible height shrinks). `favourite-cards.tsx`: title `line-clamp-2` → `truncate` with `title={item.displayTitle}`. Grid unchanged.

- [ ] **Step 4: Run** `npx vitest run "app/(application)/artifacts"` — expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add "app/(application)/artifacts/components/favourite-cards.tsx" "app/(application)/artifacts/components/artifact-preview.tsx" "app/(application)/artifacts/components/artifact-preview.test.tsx"
git commit -m "feat(artifacts): lower favourite preview cards"
```

---

### Task 5: Check it in the browser

**Files:** none (fixes found here go into the task that owns the code, as a follow-up commit).

- [ ] **Step 1:** Start the app (`next dev`, Node 22.18) against the dev/demo data and open `/artifacts`.
- [ ] **Step 2:** Verify in dark and light: every row is one line and equal height; a long title truncates while "Expired" and the agent chip stay whole; access icons show their tooltip; "…" → "Show details" unfolds the detail with tags, versions, file name and usage; "…" → "Link agent" opens the dialog; the sort control sorts by "Opens" and names it; favourites are lower and still show the top of each page; dragging a file over a row still highlights it.
- [ ] **Step 3:** Narrow the window step by step: date, owner, access disappear in that order and the title keeps its room; below `md` the menu button is a 44px target.
- [ ] **Step 4:** Take a before/after screenshot pair for the hand-over.
