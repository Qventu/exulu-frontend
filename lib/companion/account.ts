export type CompanionAccountRow = {
  type?: string | null;
  super_admin?: boolean | null;
  role_name?: string | null;
};

/** A companion account is an external user with the external role, never a super admin. */
export function isCompanionAccount(row: CompanionAccountRow): boolean {
  return row.type === "external" && row.role_name === "external" && row.super_admin !== true;
}

/**
 * Several rows can share one email (case-insensitive). The gate opens only
 * when there is at least one and every one qualifies; otherwise none does.
 */
export function companionAccountsAllowed(rows: CompanionAccountRow[]): boolean {
  return rows.length > 0 && rows.every(isCompanionAccount);
}

export async function loadCompanionAccountRows(email: string): Promise<CompanionAccountRow[]> {
  // Loaded lazily: options.ts imports the credentials check, which imports this file.
  const { pool } = await import("@/app/api/auth/[...nextauth]/options");
  const res = await pool.query(
    "SELECT users.type, users.super_admin, roles.name AS role_name FROM users LEFT JOIN roles ON users.role = roles.id WHERE LOWER(users.email) = LOWER($1)",
    [email],
  );
  return res.rows;
}

/** False for an empty email and for a failed query: the gate fails closed. */
export async function isCompanionViewer(email: string | null | undefined): Promise<boolean> {
  if (!email) return false;
  try {
    return companionAccountsAllowed(await loadCompanionAccountRows(email));
  } catch {
    return false;
  }
}
