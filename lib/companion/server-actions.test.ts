import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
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

function walk(entry: string): string[] {
  const abs = join(root, entry);
  let stat;
  try {
    stat = statSync(abs);
  } catch {
    return [];
  }
  if (stat.isFile()) return [entry];
  return readdirSync(abs).flatMap((name) =>
    name === "node_modules" || name === ".next" ? [] : walk(join(entry, name)),
  );
}

const rootFiles = () => readdirSync(root).filter((name) => statSync(join(root, name)).isFile());

// A "use server" directive on a line of its own: at the top of a module, or
// inline at the start of a function body (also an action).
const DIRECTIVE = /^\s*["']use server["'];?\s*$/m;

test("server actions exist only where they were checked for the companion host", () => {
  const found = ["app", "components", "lib", "hooks", ...rootFiles()]
    .flatMap(walk)
    .filter((f) => /\.(ts|tsx|js|jsx|mjs)$/.test(f))
    .filter((f) => !/\.test\.tsx?$/.test(f))
    .map((f) => relative("", f))
    .filter((f) => DIRECTIVE.test(readFileSync(join(root, f), "utf8")))
    .sort();
  const unexpected = found.filter((f) => !ALLOWED.includes(f));
  expect(
    unexpected,
    `New server action(s) in ${unexpected.join(", ")}. Server actions are reachable on the ` +
      "companion host (it serves /login and /artifacts/<name> to external users). Check that " +
      "this action is safe to call from there, then add the file to ALLOWED in " +
      "lib/companion/server-actions.test.ts.",
  ).toEqual([]);
});
