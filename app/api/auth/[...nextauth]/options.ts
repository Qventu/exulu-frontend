import type { NextAuthOptions } from "next-auth";
import EmailProvider from "next-auth/providers/email";
import CredentialsProvider from "next-auth/providers/credentials";
import { createTransport } from "nodemailer";
import { randomInt } from "crypto";
import PostgresAdapter from "@auth/pg-adapter"
import { Pool } from "pg"
import bcrypt from "bcryptjs";
import { SignJWT, importJWK } from "jose"
import GoogleProvider from "next-auth/providers/google";
import AzureADProvider from "next-auth/providers/azure-ad";
import { Provider } from "next-auth/providers/index";
import { isEmailDomainAllowed } from "@/lib/auth/domain-allowlist";
import { isOAuthProvider, microsoftSettings, oauthDisplayName, oauthEmail } from "@/lib/auth/oauth-providers";

const generateJWT = async (payload) => {
  const secret = process.env.NEXTAUTH_SECRET;
  if (!secret) {
    throw new Error("NEXTAUTH_SECRET is not defined");
  }
  // Convert the secret to base64url format as required by jose
  const secretBuffer = Buffer.from(secret, 'utf-8');
  const base64Secret = secretBuffer.toString('base64url');
  const jwk = await importJWK({ k: base64Secret, alg: 'HS256', kty: 'oct' });
  const jwt = await new SignJWT(payload)
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('365d')
    .sign(jwk);
  return jwt;
};

// Declare a global type for the pool to prevent TypeScript errors
declare global {
  var __db_pool: Pool | undefined;
}

// Use a singleton pattern to prevent creating multiple pools in dev mode (HMR)
export const pool = global.__db_pool || new Pool({
  host: process.env.POSTGRES_DB_HOST,
  user: process.env.POSTGRES_DB_USER,
  port: parseInt(process.env.POSTGRES_DB_PORT || "5432", 10),
  password: process.env.POSTGRES_DB_PASSWORD,
  database: process.env.POSTGRES_DB_NAME || "exulu",
  min: 2,
  max: 20,
  acquireTimeoutMillis: 30000,
  createTimeoutMillis: 30000,
  idleTimeoutMillis: 30000,
  reapIntervalMillis: 1000,
  createRetryIntervalMillis: 200,
  connectionTimeoutMillis: 10000, // set to 10 seconds, for serverless functions cold starts can take a while
});

// Store the pool in global to reuse across HMR reloads in development
if (process.env.NODE_ENV !== 'production') {
  global.__db_pool = pool;
}

function gernerateOTP() {
  return randomInt(100000, 999999);
}

const providers: Provider[] = [
  CredentialsProvider({
    name: "Credentials",
    credentials: {
      email: { label: "Email", type: "email" },
      password: { label: "Password", type: "password" },
    },
    authorize: async (credentials) => {

      const client = await pool.connect();

      try {
        if (!credentials?.email) {
          return null;
        }
        if (!credentials?.password) {
          return null;
        }
        const res = await client.query('SELECT * FROM users WHERE LOWER(email) = LOWER($1)', [credentials.email])
        if (!res?.rows?.length) {
          return null;
        }
        for (const user of res.rows) {
          // Spec §4.2: unverified external accounts are inert. An external row
          // whose "emailVerified" column (camelCase) is null/undefined has not
          // proven ownership via OTP, so it must never authenticate — even with
          // a matching password. Scoped to external users so legacy internal
          // accounts (which may predate email verification) are unaffected.
          if (user.type === "external" && user.emailVerified == null) {
            continue;
          }
          const isMatch = await bcrypt.compare(credentials.password, user.password)
          if (isMatch) {
            await client.query('UPDATE users SET last_used = $1 WHERE email = $2', [new Date(), user.email])
            return user;
          }
        }
      } finally {
        client.release();
      }
    }
  })
]

if (process.env.EMAIL_SERVER_HOST) {
  providers.push(EmailProvider({
    async sendVerificationRequest({
      identifier: email,
      token,
      url,
      provider: { server, from },
    }) {
      const { host } = new URL(url);
      const transport = createTransport(server);
      await transport.sendMail({
        to: email,
        from,
        subject: `Sign in to ${host}`,
        text: text({ token, host }),
        html: html({ token, host }),
      });
    },
    async generateVerificationToken() {
      return gernerateOTP().toString();
    },
    maxAge: 3 * 60,
    server: {
      host: process.env.EMAIL_SERVER_HOST,
      port: parseInt(process.env.EMAIL_SERVER_PORT!, 10),
      auth: {
        user: process.env.EMAIL_SERVER_USER,
        pass: process.env.EMAIL_SERVER_PASSWORD,
      },
    },
    from: process.env.EMAIL_FROM,
  }))
}
if (process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET) {
  providers.push(GoogleProvider({
    clientId: process.env.GOOGLE_CLIENT_ID,
    clientSecret: process.env.GOOGLE_CLIENT_SECRET,
    authorization: {
      params: {
        access_type: "offline",
        response_type: "code",
        scope: [
          "https://www.googleapis.com/auth/userinfo.profile",
          "https://www.googleapis.com/auth/directory.readonly",
          "https://www.googleapis.com/auth/user.emails.read",
          "https://www.googleapis.com/auth/admin.directory.group.readonly",
          "https://www.googleapis.com/auth/admin.directory.user.readonly",
          "https://www.googleapis.com/auth/userinfo.email",
          "openid",
        ].join(" "),
      }
    }
  }))
}

const microsoft = microsoftSettings(process.env);
if (microsoft) {
  providers.push(AzureADProvider({
    ...microsoft,
    // Replaces the provider's own profile(), which downloads the user's photo
    // from Microsoft Graph and returns it as a base64 data URL. With JWT
    // sessions that image would travel in the session cookie on every request.
    profile: (profile: any) => ({
      id: profile.sub,
      name: profile.name,
      email: oauthEmail(profile),
      image: null,
    }),
  }))
}

export const getAuthOptions = async (): Promise<NextAuthOptions> => {
  return {
    pages: {
      signIn: "/login",
    },
    adapter: PostgresAdapter(pool),
    session: {
      strategy: "jwt", // ✅ enable JWT sessions
    },
    jwt: {
      secret: process.env.NEXTAUTH_SECRET, // ✅ secret to sign tokens
    },
    providers,
    callbacks: {
      // Had to overwrite the default types as the oAuth specific properties 
      // such as email_verified did not get recognized.
      async signIn({ account, profile, user }: any) {

        const client = await pool.connect();

        try {
          let email = user.email;

          const oauth = isOAuthProvider(account?.provider);

          if (oauth) {
            email = oauthEmail(profile);
            if (!email) {
              console.error(`[EXULU] ${account.provider} auth failed, no email in profile.`)
              return false;
            }
          }

          if (email) {
            email = String(email).trim().toLowerCase();
          }

          /* console.log("process.env.GOOGLE_SECURITY_GROUPS", process.env.GOOGLE_SECURITY_GROUPS)
          if (
            account?.provider === "google" &&
            process.env.GOOGLE_SECURITY_GROUPS
          ) {

            const accessToken = account?.access_token;
            const refreshToken = account?.refresh_token;

            if (!accessToken || !refreshToken) {
              console.error("[EXULU] Google auth failed, no access token or refresh token")
              return false;
            }
            console.log("process.env.GOOGLE_SECURITY_GROUPS", process.env.GOOGLE_SECURITY_GROUPS)
            const allowedGroups = process.env.GOOGLE_SECURITY_GROUPS.split(",");
            const promises = allowedGroups.map(async (group) => {
              const res = await fetch(`https://admin.googleapis.com/admin/directory/v1/groups/${group}/members`, {
                headers: {
                  "Authorization": `Bearer ${accessToken}`
                }
              })
              const json = await res.json();
              console.log("[EXULU] Google auth group members", json)
              console.log("[EXULU] Google auth group members", json?.error?.errors)
              return json?.members;
            })
            const members = await Promise.all(promises).then(res => res.flat());
            const isInGroup = members.some(member => member?.email === email);
            if (!isInGroup) {
              console.error("[EXULU] Google auth failed, user not in allowed groups")
              return false;
            }
          } */

          const existingUserQueryResult = await client.query('SELECT * FROM users WHERE LOWER(email) = LOWER($1)', [email])
          let existingUser = existingUserQueryResult?.rows[0];

          if (
            !isEmailDomainAllowed(
              email,
              process.env.ALLOWED_EMAIL_DOMAINS,
              existingUser?.type,
            )
          ) {
            return false;
          }

          if (existingUser) {
            await client.query('UPDATE users SET last_used = $1 WHERE LOWER(email) = LOWER($2)', [new Date(), email])
          }

          // Rows expose the "emailVerified" column as camelCase `emailVerified`
          // (NOT snake_case) — the previous `email_verified` read was always
          // undefined, so this guard fired on EVERY sign-in and re-stamped
          // verification each time. Only stamp when genuinely unverified.
          if (existingUser && !existingUser.emailVerified) {
            await client.query('UPDATE users SET "emailVerified" = $1 WHERE LOWER(email) = LOWER($2)', [new Date(), email])
          }

          // If Google or Microsoft auth, create the user if it doesn't exist.
          if (
            !existingUser &&
            oauth
          ) {
            const name = oauthDisplayName(profile);
            const defaultRoleQueryResult = await client.query('SELECT * FROM roles WHERE name = $1', ["default"])
            const defaultRole = defaultRoleQueryResult?.rows[0];
            const insertResult = await client.query('INSERT INTO users ("email", "name", "createdAt", "updatedAt", "emailVerified", "last_used", "type", "super_admin", "role") VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING *', [email, name, new Date(), new Date(), new Date(), new Date(), "user", false, defaultRole?.id])
            existingUser = insertResult?.rows[0];
          }

          if (existingUser) {
            if (oauth) {

              const queryResult = await client.query('SELECT * FROM accounts WHERE provider = $1 AND "providerAccountId" = $2', [
                account.provider,
                account.providerAccountId
              ])

              const existingAccount = queryResult.rows[0];

              if (existingAccount) {
                await client.query('UPDATE accounts SET access_token = $1, refresh_token = $2, expires_at = $3, id_token = $4, scope = $5, session_state = $6, token_type = $7, "userId" = $8 WHERE id = $9', [
                  account.access_token,
                  account.refresh_token,
                  account.expires_at,
                  account.id_token,
                  account.scope,
                  account.session_state,
                  account.token_type,
                  existingUser.id,
                  existingAccount.id
                ])
              } else {
                await client.query('INSERT INTO accounts ("provider", "providerAccountId", "access_token", "refresh_token", "expires_at", "id_token", "scope", "session_state", "token_type", "userId", "type") VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)', [
                  account.provider,
                  account.providerAccountId,
                  account.access_token,
                  account.refresh_token,
                  account.expires_at,
                  account.id_token,
                  account.scope,
                  account.session_state,
                  account.token_type,
                  existingUser.id,
                  "oauth"
                ])
              }
            }
            return true;
          }

          return false;
        } catch (error) {
          console.error("[EXULU] Sign in callback error", error)
          return false;
        } finally {
          client.release();
        }
      },
      async jwt({ token, user }) {
        const newToken = token;
        newToken.uid = token.sub ?? 'nosub'
        const jwt = await generateJWT({
          id: user ? user.id : token.sub,
          email: user ? user.email : token.email,
        })
        newToken.jwt = jwt
        return newToken
      },

      // ✅ Add session callback
      async session({ session, token }) {
        const newSession = session;
        const newToken = token;
        if (newToken && newSession.user) {
          // @ts-ignore
          newSession.user.id = newToken.id;
          // @ts-ignore
          newSession.user.jwt = newToken.jwt
          newSession.user.email = newToken.email;
        }
        return newSession
      },
    },
    secret: process.env.NEXTAUTH_SECRET, // needed for JWT
  };
};

function html(params: { token: string; host: string }) {
  const { token, host } = params;

  const escapedHost = host.replace(/\\./g, "&#8203;.");

  const color = {
    background: "#f9f9f9",
    text: "#444",
    mainBackground: "#fff",
  };

  return `
<body style="background: ${color.background};">
  <table width="100%" border="0" cellspacing="20" cellpadding="0"
    style="background: ${color.mainBackground}; max-width: 600px; margin: auto; border-radius: 10px;">
    <tr>
      <td align="center"
        style="padding: 10px 0px; font-size: 22px; font-family: Helvetica, Arial, sans-serif; color: ${color.text};">
        Sign in to <strong>${escapedHost}</strong>
      </td>
    </tr>
    <tr>
      <td align="center" style="padding: 20px 0;">
        <table border="0" cellspacing="0" cellpadding="0">
          <tr>
            <td align="center"><strong>Sign in code:</strong> ${token}</td>
          </tr>
        </table>
      </td>
    </tr>
    <tr>
      <td align="center"
        style="padding: 0px 0px 10px 0px; font-size: 16px; line-height: 22px; font-family: Helvetica, Arial, sans-serif; color: ${color.text};">
        Keep in mind that this code will expire after <strong><em>3 minutes</em></strong>. If you did not request this email you can safely ignore it.
      </td>
    </tr>
  </table>
</body>
  `;
}

function text(params: { token: string; host: string }) {
  return `
  Sign in to ${params.host}
  
  Sign in code: ${params.token}
  
  Keep in mind that this code will expire after 3 minutes. If you did not request this email you can safely ignore it.
  `;
}