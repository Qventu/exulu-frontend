// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { answerArtifactCapture, captureArtifact } from "./artifact-capture";

const request = {
  id: "01234567-89ab-cdef-0123-456789abcdef",
  session: "session-1",
  width: 390, height: 844, settleMs: 100,
  steps: [{ action: "fill", selector: "#search", value: "</script><p>test</p>" }],
  html: "<h1>Isolated artifact</h1>",
  sampleResponses: ["{}"],
};

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  document.body.replaceChildren();
});

function loadHost() {
  const frame = document.querySelector("iframe")!;
  const post = vi.spyOn(frame.contentWindow!, "postMessage").mockImplementation(() => {});
  frame.dispatchEvent(new Event("load"));
  const [message, , ports] = post.mock.calls[0] as unknown as [{ source: string }, string, MessagePort[]];
  return { frame, message, port: ports[0] };
}

it("sends no ticket, session, API URL or credentials to a sandbox and uploads only the preview", async () => {
  const upload = vi.fn().mockResolvedValue({});
  vi.stubGlobal("fetch", upload);
  const getToken = vi.fn().mockResolvedValue("auth-secret");
  const pending = answerArtifactCapture(request, request.session, "https://imp.test", getToken);
  const { frame, message, port } = loadHost();
  expect(frame.getAttribute("sandbox")).toBe("allow-scripts allow-forms");
  expect(frame.referrerPolicy).toBe("no-referrer");
  expect(frame.srcdoc).toContain("frame-src about:");
  expect(frame.srcdoc).not.toContain(request.html);
  expect(message.source).toContain("connect-src 'none'");
  expect(message.source).toContain("frame-src 'none'");
  expect(message.source).toContain(request.html);
  expect(message.source).not.toContain("</script><p>test");
  for (const secret of [request.session, request.id, "imp.test", "auth-secret"])
    expect(JSON.stringify(message)).not.toContain(secret);
  expect(getToken).not.toHaveBeenCalled();
  const result = { image: "data:image/jpeg;base64,/9j/AAAA", thumbnail: "data:image/jpeg;base64,/9j/BBBB", overflow: false, errors: 0 };
  port.postMessage({ ...result, url: "https://other.invalid", text: "ignored" });
  await pending;
  expect(JSON.parse(upload.mock.calls[0][1].body)).toEqual(result);
  expect(upload).toHaveBeenCalledWith(
    "https://imp.test/sidekick/artifacts/capture/" + request.id,
    expect.objectContaining({
      headers: expect.objectContaining({ Authorization: "Bearer auth-secret", Session: request.session }),
      method: "POST",
    }),
  );
  expect(document.querySelector("iframe")).toBeNull();
});

it("ignores stale requests, invalid paths and oversized inputs before mounting a frame", async () => {
  const getToken = vi.fn();
  for (const change of [{ session: "another" }, { id: "../anything" }, { width: 1700 }, { steps: Array(17).fill({}) }]) {
    await answerArtifactCapture({ ...request, ...change }, request.session, "https://imp.test", getToken);
  }
  expect(document.querySelector("iframe")).toBeNull();
  expect(getToken).not.toHaveBeenCalled();
});

it("discards arbitrary frame output and reports only a fixed failure", async () => {
  const pending = captureArtifact(request);
  loadHost().port.postMessage({ image: "https://other.invalid", result: "not a screenshot" });
  expect(await pending).toEqual({ error: "unsupported" });
  expect(document.querySelector("iframe")).toBeNull();
});

it("cleans up an unresponsive sandbox", async () => {
  vi.useFakeTimers();
  const pending = captureArtifact(request);
  vi.advanceTimersByTime(10000);
  expect(await pending).toEqual({ error: "timeout" });
  expect(document.querySelector("iframe")).toBeNull();
});
