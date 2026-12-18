import { importJWK, SignJWT } from "jose";

import { personalTokenMaxAgeDays } from "./token-lifetime";

/**
 * Sign the personal token (HS256). Expiry is a numeric timestamp, so the
 * lifetime never depends on how a number prints (jose's "<n>d" strings reject
 * exponent notation).
 */
export async function signPersonalToken(
  payload: Record<string, unknown>,
  secret: string,
  nowSeconds: number = Math.floor(Date.now() / 1000),
): Promise<string> {
  // Convert the secret to base64url format as required by jose
  const base64Secret = Buffer.from(secret, "utf-8").toString("base64url");
  const jwk = await importJWK({ k: base64Secret, alg: "HS256", kty: "oct" });
  return new SignJWT(payload)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt(nowSeconds)
    .setExpirationTime(nowSeconds + personalTokenMaxAgeDays() * 86400)
    .sign(jwk);
}
