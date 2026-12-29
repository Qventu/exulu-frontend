# Artifacts list declutter — design

**Status:** 2026-12-16, awaiting approval. Small change, short design.
**Author:** Claude Fable 5.2 for daniel.claessen
**Repo:** `exulu/frontend` only. No backend change.

## Intent

People come to `/artifacts` mostly to **open** an artifact. Today the list reads as
cluttered: rows are one to three lines high, the name cell carries up to six kinds of
chips and links, ten columns fight for width, and raw slugs with UUID prefixes stand
in for titles. The list should be scannable in one pass: find the name, click it.
Everything that serves managing (usage, versions, tags, linking) steps back one level.

## Goals

- Every row is one line and the same height.
- The name is the strongest element in the row; purple appears only for real state.
- Nothing is removed from the product: every piece of information and every action
  that leaves the row is still reachable in the row detail or the "…" menu.

## Non-goals

- No change to dialogs, the viewer, bulk actions, scope/type filters, search, grouping.
- No gallery view, no separate "manage" mode (approaches B and C below).

## Anti-goals

- Sorting by a column that is no longer visible must not become impossible.
- Keyboard and screen-reader paths (title link, labelled controls) must not regress.

## Approaches

- **A — slim the table (picked by Daniel).** Same table, fewer columns, single-line
  rows, secondary actions into the menu. Smallest change; sorting, selection and
  grouping keep working.
- **B — gallery of preview cards.** Nicest for opening, but live previews for a large
  library are slow, non-HTML kinds have none, and managing gets harder.
- **C — open mode / manage mode.** Cleanest separation, but more work and a mode
  people must discover.

## Design

Decided with Daniel: approach A; one-line rows; columns reduced to owner, last opened
and access-as-icon; "Link agent", copy link and details move into the "…" menu;
favourite cards get lower. The rest below is the author's call.

### Row (`components/artifact-row.tsx`)

```
☐ ★ ▢ ausschreibungen   ◆ Ausschreibungs-Agent      User 207   vor 3 Std.   👥  ⋯
☐ ☆ ▢ open_pulse_pitch_raiffeisenbank…  Abgelaufen  Du         Noch nie     🌐  ⋯
```

- **Name cell:** kind icon, title on one line (`truncate`, full title in `title`).
  After the title, only state that changes what clicking does or means:
  the "Expired" badge, the "Drop to replace" badge while dragging, and the bound
  agent as a quiet outline chip (first agent, then `+n`).
- **Leaves the row** (all already shown in the row detail): versions chip, tags,
  the second line (file name / description), the stale note, the inline type and
  access texts, the "Link agent / Manage agents" link.
- **Templates:** the two inline buttons go. Download becomes one icon button in the
  actions cell (templates only); "Replace file" is already in the menu.
- **Columns:** select, star, name, owner, last opened (relative), access, actions.
  Type, modified and opens (30 d) columns are removed.
  Legacy backend (no usage data): the date column shows "Modified" instead.
- **Access:** icon only (globe / lock / people) with tooltip and `sr-only` label.
- **Actions cell:** the "…" menu only (plus the template download icon).

### Title cleanup (`items.ts`)

When no title was stored, `displayTitle` is the slug with a leading UUID
(`xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx-`/`_`) and a trailing `.html`/`.htm` removed.
No re-capitalising or word-splitting: a guessed title that is wrong is worse than a
slug. A stored title is never touched. Search still matches the full slug (`name`).

### Menu (`components/row-menu.tsx`)

Adds "Show details / Hide details" (first group) and, where linking is allowed
(same `canLink` rule as today), "Link agent / Manage agents" (manage group).

### Sorting (`components/artifact-table.tsx`, `artifacts-client.tsx`)

Visible columns keep their sortable headers (name, owner, last opened). The existing
sort menu, today shown only on narrow containers, moves into the toolbar next to
"Group by" and is always visible; it keeps all six keys (incl. type, modified, opens).

### Favourite cards (`components/favourite-cards.tsx`)

Preview aspect `16/10` → `16/7` (top-aligned crop), title on one line. Grid unchanged
(up to four across).

### Responsive (`components/artifact-table.css`)

Container rules shrink to the remaining columns: last opened hides first, then owner,
then access; the kind icon last, as today.

## Left to the builder

- Exact column widths and container breakpoints.
- i18n keys for the new menu items (en + de), reusing existing strings where they fit.
- Updating `artifact-table.test.tsx`, `artifacts-client.test.tsx`, `items` tests to the
  new row; adding tests for the title cleanup and the two new menu items.

## Verification

Unit tests green for the artifacts folder; the page checked in the browser in light and
dark with the demo/dev data: one-line rows, sort menu, details via menu, agent linking
via menu, template download, drag-to-replace still highlighted.
