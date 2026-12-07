import { beforeEach, describe, expect, test, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

import ArtifactsLayout from "./layout";

vi.mock("@/lib/fonts", () => ({ fontVariables: "" }));

let requestHeaders: Record<string, string> = {};
vi.mock("next/headers", () => ({
  headers: async () => new Headers(requestHeaders),
}));

const render = async () =>
  renderToStaticMarkup(await ArtifactsLayout({ children: <main>x</main> }));

describe("artifacts layout", () => {
  beforeEach(() => {
    vi.unstubAllEnvs();
    vi.stubEnv("BACKEND", "http://backend.test");
    vi.stubEnv("EXULU_COMPANION_HOST", "companion.test");
    requestHeaders = { host: "app.test" };
  });

  test("other hosts: the backend favicon as before", async () => {
    const html = await render();
    expect(html).toContain('<link rel="icon" href="http://backend.test/favicon.png" type="image/png"/>');
  });

  test("companion host: same-origin icon, no backend origin in the page", async () => {
    requestHeaders = { host: "companion.test" };
    const html = await render();
    expect(html).toContain('href="/favicon.ico"');
    expect(html).not.toContain("backend.test");
  });

  test("companion by X-Forwarded-Host: same-origin icon", async () => {
    requestHeaders = { host: "app.test", "x-forwarded-host": "companion.test" };
    expect(await render()).not.toContain("backend.test");
  });
});
