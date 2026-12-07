/**
 * The NextAuth actions that exist on the companion host: reading the session
 * and providers, signing in with a password, signing out. Everything else
 * (e-mail codes, Google, Microsoft, the built-in sign-in page) is closed there.
 */
const ALLOWED: ReadonlySet<string> = new Set([
  "GET /api/auth/csrf",
  "GET /api/auth/session",
  "GET /api/auth/providers",
  "GET /api/auth/error",
  "GET /api/auth/signout",
  "POST /api/auth/signout",
  "POST /api/auth/callback/credentials",
  "POST /api/auth/_log",
]);

export function isCompanionAuthAction(method: string, pathname: string): boolean {
  return ALLOWED.has(`${method.toUpperCase()} ${pathname}`);
}
