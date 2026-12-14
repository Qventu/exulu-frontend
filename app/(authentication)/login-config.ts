import { microsoftSettings } from "@/lib/auth/oauth-providers";
import { safeDestination } from "@/lib/auth/safe-destination";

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

/**
 * Icon, touch icon and cover image of the login shell. On the companion host
 * only same-origin assets: the backend address must not reach external visitors.
 */
export function loginAssetsFor(env: Record<string, string | undefined>, companion: boolean) {
  if (companion) {
    return { icon: "/favicon.ico", appleTouchIcon: undefined, cover: undefined };
  }
  return {
    icon: env.BACKEND + "/favicon.png",
    appleTouchIcon: env.BACKEND + "/favicon.png",
    cover: env.BACKEND ? `${env.BACKEND}/cover.jpg` : undefined,
  } as { icon: string; appleTouchIcon: string | undefined; cover: string | undefined };
}

export type LoginLanding =
  | { kind: "form" }
  | { kind: "redirect"; to: string }
  | { kind: "signedIn" }
  | { kind: "externalAccount" };

/**
 * Where /login, or a sign-in just completed on it, leads. Signed in, the safe
 * `?destination` or "/". On the companion host "/" is a 404, so without a
 * destination there the page shows a short signed-in state instead.
 *
 * `externalElsewhere`: the signed-in account is external and the public
 * surface has its own hostname. Every internal route sends such an account
 * back here, so a redirect would loop; the page names the account and offers
 * to sign out on THIS host or to go to the customer address.
 */
export function loginLanding(input: {
  signedIn: boolean;
  destination: string | null | undefined;
  companion: boolean;
  externalElsewhere?: boolean;
}): LoginLanding {
  if (!input.signedIn) return { kind: "form" };
  const to = safeDestination(input.destination);
  if (input.companion && to === "/") return { kind: "signedIn" };
  if (input.externalElsewhere && !input.companion) return { kind: "externalAccount" };
  return { kind: "redirect", to };
}
