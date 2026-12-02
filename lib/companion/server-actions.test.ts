import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";

/**
 * Server actions are POST endpoints Next answers on whatever page path the
 * request names, so the proxy's path rules do not scope them. The companion
 * host serves /login and /artifacts/<name>; every server action in the app is
 * reachable from there. Today that is safe only because the two that exist
 * are harmless to an external visitor. A new one has to be checked for that
 * before it is added to the list below.
 */
const ALLOWED = [
  "app/artifacts/[artifact_name]/actions.ts",
  "app/public/agents/[id]/actions.ts",
];

const root = process.cwd();

// Not source of ours, or not code at all.
const SKIP = new Set(["node_modules", ".next", ".git", ".superpowers", "public", "docs", "messages"]);

function walk(base: string, entry = ""): string[] {
  const abs = join(base, entry);
  if (statSync(abs).isFile()) return [entry];
  return readdirSync(abs).flatMap((name) => (SKIP.has(name) ? [] : walk(base, join(entry, name))));
}

// The directive as a statement: at the start of a line (after whitespace), in
// either quote style, followed by `;`, a comment, more code on the same line,
// or the end of the line. Covers a module-level directive and one inline at
// the start of a function body.
export const DIRECTIVE = /^\s*(["'])use server\1\s*(?:;|\/\/|\/\*|$|\s)/m;

export function hasUseServer(source: string): boolean {
  return DIRECTIVE.test(source);
}

export function findServerActions(base: string): string[] {
  return walk(base)
    .filter((f) => /\.(ts|tsx|js|jsx|mjs|cjs|mts|cts)$/.test(f))
    .filter((f) => !/\.test\.[cm]?[jt]sx?$/.test(f))
    .filter((f) => hasUseServer(readFileSync(join(base, f), "utf8")))
    .sort();
}

test("detects the directive in every spelling, and not in prose", () => {
  for (const source of [
    '"use server";\nexport async function a() {}',
    "'use server'\nexport async function a() {}",
    '"use server" // trailing comment\nexport {}',
    "'use server'; /* trailing */ export {}",
    '"use server"; export async function a() {}',
    "'use server'; export async function a() {}",
    "async function a() {\n  'use server'; return 1;\n}",
    "async function a() {\n  \"use server\"\n  return 1;\n}",
  ]) {
    expect(hasUseServer(source), source).toBe(true);
  }
  for (const source of [
    'const s = "use server";',
    '// "use server"\nexport {}',
    'import { x } from "use server-thing";',
    "export const note = 'we do not use server actions';",
  ]) {
    expect(hasUseServer(source), source).toBe(false);
  }
});

test("the scan finds probes in nested directories and skips test files and node_modules", () => {
  const dir = mkdtempSync(join(tmpdir(), "server-actions-probe-"));
  try {
    for (const [file, content] of [
      ["i18n/request.ts", '"use server"; export async function a() {}\n'],
      ["queries/q.ts", "'use server' // note\nexport {}\n"],
      ["lib/ok.ts", "export {}\n"],
      ["lib/x.test.ts", '"use server";\n'],
      ["node_modules/p/index.js", '"use server";\n'],
    ] as const) {
      mkdirSync(join(dir, file, ".."), { recursive: true });
      writeFileSync(join(dir, file), content);
    }
    expect(findServerActions(dir)).toEqual(["i18n/request.ts", "queries/q.ts"]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("server actions exist only where they were checked for the companion host", () => {
  const found = findServerActions(root);
  const unexpected = found.filter((f) => !ALLOWED.includes(f));
  expect(
    unexpected,
    `New server action(s) in ${unexpected.join(", ")}. Server actions are reachable on the ` +
      "companion host (it serves /login and /artifacts/<name> to external users). Check that " +
      "this action is safe to call from there, then add the file to ALLOWED in " +
      "lib/companion/server-actions.test.ts.",
  ).toEqual([]);
});
