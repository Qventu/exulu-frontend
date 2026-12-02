/**
 * The `?destination` deep link after login. Same-origin paths only: one
 * leading "/", never "//" or "/\" (browsers read both as another host), no
 * scheme, no control characters. Anything else is the default, "/".
 */
export function safeDestination(raw: string | null | undefined): string {
  if (!raw) return "/";
  let destination = raw;
  try {
    destination = decodeURIComponent(raw);
  } catch {
    // keep the raw value — same tolerance as before
  }
  if (!destination.startsWith("/")) return "/";
  if (destination.startsWith("//") || destination.startsWith("/\\")) return "/";
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(destination)) return "/";
  return destination;
}
