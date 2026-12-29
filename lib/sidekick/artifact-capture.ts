// The client receives this data exclusively through a live, transient SDK chunk.
// The request id, session, API URL and authorization stay outside both frames.
export type CaptureInput = {
  html: string;
  width: number;
  height: number;
  steps: { action: string; selector: string; value?: string }[];
  settleMs: number;
  sampleResponses?: string[];
};

export type CaptureResult =
  | { image: string; thumbnail: string; overflow: boolean; errors: number }
  | { error: "timeout" | "large" | "unsupported" | "step"; step?: number };

// The trusted middle frame restricts navigation of the artifact itself. Both
// documents have opaque origins. Only the middle frame gets a port to IMP.
const policy = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'";
const head = (frames: string) =>
  `<!doctype html><meta http-equiv="Content-Security-Policy" content="${policy}; frame-src ${frames}"><meta name="referrer" content="no-referrer"><meta http-equiv="x-dns-prefetch-control" content="off">`;

const host = head("about:") + String.raw`
<style>body{margin:0}iframe{display:block;width:100vw;height:100vh;border:0}</style>
<script>
addEventListener("message", function start(event) {
  if (event.source !== parent || !event.ports[0]) return;
  removeEventListener("message", start);
  const port = event.ports[0];
  const child = document.createElement("iframe");
  child.setAttribute("sandbox", "allow-scripts allow-forms");
  child.referrerPolicy = "no-referrer";
  const { source, viewer } = event.data;
  let answered = false;
  addEventListener("message", e => {
    if (e.source !== child.contentWindow) return;
    if (e.data?.type === "preview") {
      port.postMessage(e.data.result);
    } else if (viewer !== undefined && !answered && e.data?.type === "exulu:identity:request") {
      answered = true;
      const channel = new MessageChannel();
      child.contentWindow.postMessage({ type: "exulu:identity:channel", v: 1 }, "*", [channel.port2]);
      const reply = () => channel.port1.postMessage(viewer
        ? { type: "exulu:identity:grant", v: 1, token: "sample", backendOrigin: "https://preview.invalid", user: { name: "Sample viewer", email: null } }
        : { type: "exulu:identity:denied", v: 1, reason: "Signed out" });
      channel.port1.onmessage = m => { if (m.data?.type === "exulu:identity:refresh") reply(); };
      reply();
    }
  });
  child.srcdoc = source;
  document.body.append(child);
});
</script><body>`;

// A self-contained script for an opaque srcdoc. Keep its source independent
// of bundler transformations. User-provided steps are JSON, never executable.
const runner = String.raw`
(({ steps, settleMs, sampleResponses }) => {
  const send = result => parent.postMessage({ type: "preview", result }, "*");
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
  let errors = 0;
  addEventListener("error", () => errors++);
  addEventListener("unhandledrejection", () => errors++);
  if (sampleResponses?.length) {
    window.fetch = async (input, init) => {
      const req = new Request(input, init);
      if (req.method !== "POST" || req.url !== "https://preview.invalid/graphql")
        throw new TypeError("Only sample GraphQL responses are available");
      return new Response(sampleResponses.shift() ?? '{"errors":[{"message":"No sample response remaining"}]}',
        { headers: { "content-type": "application/json" } });
    };
  }

  async function replay({ action, selector, value = "" }) {
    const until = performance.now() + 1800;
    let el;
    for (;;) {
      const targets = document.querySelectorAll(selector);
      el = targets.length === 1 && targets[0];
      if (el && el.getClientRects().length && getComputedStyle(el).visibility === "visible" &&
          (action === "waitFor" || !el.matches(":disabled"))) break;
      if (performance.now() > until) throw Error();
      await sleep(40);
    }
    if (action === "waitFor") return;
    el.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" });
    if (action === "scroll") return;
    if (action === "click") return el.click();
    if (action === "fill" || action === "select") {
      if (!el.matches(action === "fill" ? "input:not([type=file]), textarea" : "select") || el.readOnly)
        throw Error();
      el.value = value;
      if (el.value !== value) throw Error();
      for (const name of ["input", "change"]) el.dispatchEvent(new Event(name, { bubbles: true }));
      return;
    }
    if (action !== "press" || !["Enter", "Space", "Escape"].includes(value)) throw Error();
    const key = value === "Space" ? " " : value;
    const dispatch = name => el.dispatchEvent(new KeyboardEvent(name, { key, bubbles: true, cancelable: true }));
    if (dispatch("keydown")) {
      const dialog = el.closest("dialog[open]");
      if (key === "Escape" && dialog && dialog.dispatchEvent(new Event("cancel", { cancelable: true })))
        dialog.close();
      else if (key !== "Escape" && el.matches("button, [type=submit], [type=checkbox], [type=radio]"))
        el.click();
      else if (key === "Enter" && el.form) el.form.requestSubmit();
    }
    dispatch("keyup");
  }

  async function snapshot() {
    await document.fonts.ready;
    const w = innerWidth, h = innerHeight;
    const copy = document.documentElement.cloneNode(true);
    // DOM cloning misses the current value of form controls and canvas pixels.
    const fields = "input, textarea, option, canvas";
    const live = document.querySelectorAll(fields);
    copy.querySelectorAll(fields).forEach((el, i) => {
      const src = live[i];
      if (el.tagName === "OPTION") el.toggleAttribute("selected", src.selected);
      if (el.tagName === "TEXTAREA") el.textContent = src.value;
      if (el.tagName === "INPUT") {
        el.setAttribute("value", src.type === "password" ? "" : src.value);
        el.toggleAttribute("checked", src.checked);
      }
      if (el.tagName === "CANVAS") {
        const image = new Image();
        for (const a of el.attributes) image.setAttribute(a.name, a.value);
        image.src = src.toDataURL();
        el.replaceWith(image);
      }
    });
    copy.querySelectorAll("script, link, meta, iframe, object, embed, base").forEach(el => el.remove());
    // The SVG root owns :root and there is no native dialog top layer here.
    for (const style of copy.querySelectorAll("style"))
      style.textContent = style.textContent.replaceAll(":root", "html");
    const fix = document.createElement("style");
    fix.textContent = "*,*::before,*::after{transition:none!important;animation:none!important}" +
      "html{width:100%;height:100%;overflow:hidden;position:relative;top:-" + scrollY + "px;left:-" + scrollX + "px}" +
      "dialog[open]{position:absolute!important;z-index:2147483647!important;top:" + scrollY + "px!important}";
    copy.querySelector("head").append(fix);
    const xml = new XMLSerializer().serializeToString(copy);
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + h +
      '"><foreignObject width="100%" height="100%">' + xml + '</foreignObject></svg>';
    const img = new Image();
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
    await img.decode();
    const canvas = document.createElement("canvas");
    function jpeg(width, height, quality) {
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);
      return canvas.toDataURL("image/jpeg", quality);
    }
    const image = jpeg(w, h, 0.87);
    if (image.length > 5000023) return send({ error: "large" });
    for (const limit of [512, 384, 256, 160]) {
      const ratio = Math.min(1, limit / Math.max(w, h));
      const thumbnail = jpeg(Math.round(w * ratio), Math.round(h * ratio), 0.76);
      if (thumbnail.length <= 32768)
        return send({ image, thumbnail, errors: Math.min(999, errors), overflow: document.documentElement.scrollWidth > w });
    }
    send({ error: "large" });
  }

  addEventListener("load", async () => {
    await sleep(0);
    for (const [i, step] of steps.entries()) {
      try { await replay(step); } catch { return send({ error: "step", step: i + 1 }); }
      await sleep(20);
    }
    await sleep(settleMs);
    try { await snapshot(); } catch { send({ error: "unsupported" }); }
  }, { once: true });
})`;

function parseResult(data: unknown): CaptureResult {
  const result = data as Partial<CaptureResult> | null;
  if (result && "error" in result) {
    if (result.error === "large") return { error: "large" };
    if (result.error === "step" && Number.isInteger(result.step))
      return { error: "step", step: result.step };
  }
  if (result && "image" in result) {
    const { image, thumbnail, errors, overflow } = result;
    if (typeof image === "string" && image.length <= 5_000_023 && image.startsWith("data:image/jpeg;base64,/9j/") &&
        typeof thumbnail === "string" && thumbnail.length <= 32768 && thumbnail.startsWith("data:image/jpeg;base64,/9j/") &&
        typeof errors === "number" && Number.isInteger(errors) && errors >= 0 && errors <= 999 && typeof overflow === "boolean")
      return { image, thumbnail, errors, overflow };
  }
  return { error: "unsupported" };
}

export function captureArtifact({ html, width, height, steps, settleMs, sampleResponses }: CaptureInput) {
  return new Promise<CaptureResult>((resolve) => {
    const frame = document.createElement("iframe");
    const channel = new MessageChannel();
    const finish = (result: CaptureResult) => {
      clearTimeout(timer);
      channel.port1.close();
      frame.remove();
      resolve(result);
    };
    const timer = setTimeout(() => finish({ error: "timeout" }), 10000);
    channel.port1.onmessage = e => finish(parseResult(e.data));
    frame.setAttribute("sandbox", "allow-scripts allow-forms");
    frame.setAttribute("aria-hidden", "true");
    frame.inert = true;
    frame.tabIndex = -1;
    frame.referrerPolicy = "no-referrer";
    frame.style.cssText = "position:fixed;left:0;top:0;opacity:0;pointer-events:none;border:0;max-width:none;max-height:none";
    frame.style.width = width + "px";
    frame.style.height = height + "px";
    frame.onload = () => {
      frame.onload = null;
      const params = JSON.stringify({ steps, settleMs, sampleResponses }).replaceAll("<", "\\u003c");
      const source = head("'none'") + "<script>" + runner + "(" + params + ")</script>" + html;
      frame.contentWindow?.postMessage({ source, viewer: sampleResponses && sampleResponses.length > 0 }, "*", [channel.port2]);
    };
    frame.srcdoc = host;
    document.body.append(frame);
  });
}

/** The frame only receives CaptureInput. It cannot pick the callback, request
 * headers or result text. No history rendering path invokes this function. */
export async function answerArtifactCapture(
  data: unknown,
  session: string,
  backend: string,
  getToken: () => Promise<string | undefined>,
) {
  const request = data as CaptureInput & { session: string; id: string };
  if (!request || request.session !== session || typeof request.id !== "string" ||
      !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(request.id)) return;
  const { width, height, html, steps } = request;
  if (!Number.isInteger(width) || width < 320 || width > 1600 ||
      !Number.isInteger(height) || height < 320 || height > 1200 ||
      typeof html !== "string" || html.length > 8 * 1024 * 1024 ||
      !Array.isArray(steps) || steps.length > 16) return;
  const result = await captureArtifact(request).catch(() => ({ error: "unsupported" }));
  const token = await getToken();
  if (!token) return;
  await fetch(backend + "/sidekick/artifacts/capture/" + request.id, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + token, Session: session },
    body: JSON.stringify(result),
    redirect: "error",
    signal: AbortSignal.timeout(4000),
  });
}
