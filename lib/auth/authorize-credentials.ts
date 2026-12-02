import { companionAccountsAllowed } from "@/lib/companion/account";
import { isCompanionRequest, type HostRoutingConfig } from "@/lib/host-routing";

export interface AuthorizeDeps {
  query: (sql: string, params: unknown[]) => Promise<{ rows: any[] }>;
  compare: (plain: string, hash: string) => Promise<boolean>;
  config: HostRoutingConfig;
  now?: () => Date;
}

export async function authorizeCredentials(
  credentials: { email?: string; password?: string } | undefined,
  headers: Record<string, string | undefined> | undefined,
  deps: AuthorizeDeps,
): Promise<any | null> {
  if (!credentials?.email) return null;
  if (!credentials?.password) return null;

  const res = await deps.query(
    "SELECT users.*, roles.name AS role_name FROM users LEFT JOIN roles ON users.role = roles.id WHERE LOWER(users.email) = LOWER($1)",
    [credentials.email],
  );
  if (!res?.rows?.length) return null;

  // On the companion host only external accounts sign in, and when the email
  // is shared with an internal row, nobody does.
  if (
    isCompanionRequest(headers?.host, headers?.["x-forwarded-host"], deps.config) &&
    !companionAccountsAllowed(res.rows)
  ) {
    return null;
  }

  for (const user of res.rows) {
    // Spec §4.2: unverified external accounts are inert. An external row
    // whose "emailVerified" column (camelCase) is null/undefined has not
    // proven ownership via OTP, so it must never authenticate — even with
    // a matching password. Scoped to external users so legacy internal
    // accounts (which may predate email verification) are unaffected.
    if (user.type === "external" && user.emailVerified == null) continue;
    if (await deps.compare(credentials.password, user.password)) {
      await deps.query("UPDATE users SET last_used = $1 WHERE email = $2", [
        (deps.now ?? (() => new Date()))(),
        user.email,
      ]);
      return user;
    }
  }
  return null;
}
