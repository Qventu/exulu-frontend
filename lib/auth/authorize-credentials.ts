import { companionAccountsAllowed } from "@/lib/companion/account";
import { isCompanionRequest, type HostRoutingConfig } from "@/lib/host-routing";

// A fixed, valid bcrypt hash (cost 12, like external accounts) that no password
// matches. On the companion host a refusal runs one compare against it, so the
// response time does not reveal whether an email belongs to an external account.
const DUMMY_HASH = "$2b$12$NCXRkT8F2MqI1TnSp.uqFe8AGkl1iikTvtHnbJkJxZq68ffC/4wam";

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

  const companion = isCompanionRequest(
    headers?.host,
    headers?.["x-forwarded-host"],
    deps.config,
  );
  const refuse = async () => {
    if (companion) await deps.compare(credentials.password!, DUMMY_HASH);
    return null;
  };

  const res = await deps.query(
    "SELECT users.*, roles.name AS role_name FROM users LEFT JOIN roles ON users.role = roles.id WHERE LOWER(users.email) = LOWER($1)",
    [credentials.email],
  );
  if (!res?.rows?.length) return refuse();

  // On the companion host only external accounts sign in, and when the email
  // is shared with an internal row, nobody does.
  if (companion && !companionAccountsAllowed(res.rows)) return refuse();

  let compared = false;

  for (const user of res.rows) {
    // Spec §4.2: unverified external accounts are inert. An external row
    // whose "emailVerified" column (camelCase) is null/undefined has not
    // proven ownership via OTP, so it must never authenticate — even with
    // a matching password. Scoped to external users so legacy internal
    // accounts (which may predate email verification) are unaffected.
    if (user.type === "external" && user.emailVerified == null) continue;
    compared = true;
    if (await deps.compare(credentials.password, user.password)) {
      await deps.query("UPDATE users SET last_used = $1 WHERE email = $2", [
        (deps.now ?? (() => new Date()))(),
        user.email,
      ]);
      return user;
    }
  }
  // Unverified external accounts skip the compare above; keep the timing alike.
  return compared ? null : refuse();
}
