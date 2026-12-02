import { microsoftSettings } from "@/lib/auth/oauth-providers";

/**
 * What the login screen learns about the server. On the companion host it is
 * email + password and nothing else: no OAuth, no code by email, and no
 * backend address.
 */
export function loginConfigFor(env: Record<string, string | undefined>, companion: boolean) {
  if (companion) {
    return {
      backend: "",
      google_client_id: "",
      microsoft_enabled: false,
      auth_mode: "password",
      public_auth: { otp_available: false },
    };
  }
  return {
    backend: env.BACKEND || "",
    google_client_id: env.GOOGLE_CLIENT_ID || "",
    microsoft_enabled: !!microsoftSettings(env),
    auth_mode: env.AUTH_MODE || "",
    public_auth: { otp_available: !!env.EMAIL_SERVER_HOST },
  };
}
