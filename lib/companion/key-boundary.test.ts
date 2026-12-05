import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { expect, test } from "vitest";

const root = process.cwd();
const read = (f: string) => readFileSync(join(root, f), "utf8");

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

const sources = (roots: string[]) =>
  roots.flatMap(walk).filter((f) => /\.(ts|tsx|js|mjs)$/.test(f)).map((f) => relative("", f));

const filesContaining = (needle: string, roots: string[]) =>
  sources(roots).filter((f) => read(f).includes(needle));

// Every source file at the repo root (proxy.ts, next.config.js, configs, ...).
const rootFiles = () =>
  readdirSync(root).filter((name) => statSync(join(root, name)).isFile());

const clientModules = () =>
  sources(["app", "components", "lib", "hooks"])
    .filter((f) => /\.tsx?$/.test(f))
    .filter((f) => /^\s*(\/\/[^\n]*\n|\/\*[\s\S]*?\*\/\s*)*["']use client["']/.test(read(f)));

test("only lib/companion/server.ts reads the companion key", () =>
  expect(
    filesContaining("EXULU_COMPANION_KEY", [
      "app",
      "components",
      "lib",
      "hooks",
      "scripts",
      ...rootFiles(),
    ])
      .filter((f) => !f.endsWith(".test.ts") && !f.endsWith(".test.tsx")),
  ).toEqual(["lib/companion/server.ts"]));

test("no client module imports the server module", () =>
  expect(clientModules().filter((f) => read(f).includes("lib/companion/server"))).toEqual([]));

test("next.config.js does not expose companion settings", () =>
  expect(read("next.config.js")).not.toContain("EXULU_COMPANION"));
