import { describe, expect, test } from "vitest";

import { loginConfigFor, loginAssetsFor, loginLanding } from "./login-config";

const env = {
  AUTH_MODE: "otp",
  GOOGLE_CLIENT_ID: "g",
  MICROSOFT_CLIENT_ID: "m",
  MICROSOFT_CLIENT_SECRET: "s",
  MICROSOFT_TENANT_ID: "t",
  AZURE_AD_CLIENT_ID: "m",
  AZURE_AD_CLIENT_SECRET: "s",
  AZURE_AD_TENANT_ID: "t",
  EMAIL_SERVER_HOST: "smtp.test",
  BACKEND: "http://b",
};

describe("loginConfigFor", () => {
  test("other hosts: today's values", () => {
    const c = loginConfigFor(env, false);
    expect(c.backend).toBe("http://b");
    expect(c.google_client_id).toBe("g");
    expect(c.auth_mode).toBe("otp");
    expect(c.public_auth).toEqual({ otp_available: true });
    expect(c.microsoft_enabled).toBe(true);
  });

  test("other hosts: empty env gives empty strings and false", () => {
    expect(loginConfigFor({}, false)).toEqual({
      backend: "",
      google_client_id: "",
      microsoft_enabled: false,
      auth_mode: "",
      public_auth: { otp_available: false },
    });
  });

  test("companion host: email and password only, whatever the env says", () => {
    expect(loginConfigFor(env, true)).toEqual({
      backend: "",
      google_client_id: "",
      microsoft_enabled: false,
      auth_mode: "password",
      public_auth: { otp_available: false },
    });
  });
});

describe("loginAssetsFor", () => {
  test("other hosts: the backend URLs as before", () => {
    expect(loginAssetsFor({ BACKEND: "http://b" }, false)).toEqual({
      icon: "http://b/favicon.png",
      appleTouchIcon: "http://b/favicon.png",
      cover: "http://b/cover.jpg",
    });
    expect(loginAssetsFor({}, false)).toEqual({
      icon: "undefined/favicon.png",
      appleTouchIcon: "undefined/favicon.png",
      cover: undefined,
    });
  });

  test("companion host: same-origin icon only, no absolute URL, no backend", () => {
    const a = loginAssetsFor({ BACKEND: "http://b" }, true);
    expect(a).toEqual({ icon: "/favicon.ico", appleTouchIcon: undefined, cover: undefined });
    expect(JSON.stringify(a)).not.toContain("http");
    expect(JSON.stringify(a)).not.toContain("b/");
  });
});

describe("loginLanding", () => {
  test("not signed in: the form, on every host", () => {
    expect(loginLanding({ signedIn: false, destination: "/artifacts/x", companion: true })).toEqual({ kind: "form" });
    expect(loginLanding({ signedIn: false, destination: null, companion: false })).toEqual({ kind: "form" });
  });

  test("companion, signed in, no safe destination: the signed-in state, no redirect to the 404 at /", () => {
    for (const destination of [undefined, null, "", "/", "//evil.example.com", "https://evil.example.com"]) {
      expect(loginLanding({ signedIn: true, destination, companion: true })).toEqual({ kind: "signedIn" });
    }
  });

  test("companion, signed in, with a destination: redirect there", () => {
    expect(loginLanding({ signedIn: true, destination: "/artifacts/x", companion: true })).toEqual({
      kind: "redirect",
      to: "/artifacts/x",
    });
  });

  test("external account, public surface on another hostname: the notice, never a redirect back into the loop", () => {
    for (const destination of [undefined, "/", "/chat/1"]) {
      expect(
        loginLanding({ signedIn: true, destination, companion: false, externalElsewhere: true }),
      ).toEqual({ kind: "externalAccount" });
    }
  });

  test("external account: not signed in is still the form, and the companion host keeps its own rules", () => {
    expect(
      loginLanding({ signedIn: false, destination: null, companion: false, externalElsewhere: true }),
    ).toEqual({ kind: "form" });
    expect(
      loginLanding({ signedIn: true, destination: null, companion: true, externalElsewhere: true }),
    ).toEqual({ kind: "signedIn" });
    expect(
      loginLanding({ signedIn: true, destination: "/artifacts/x", companion: true, externalElsewhere: true }),
    ).toEqual({ kind: "redirect", to: "/artifacts/x" });
  });

  test("other hosts: as before, the safe destination or /", () => {
    expect(loginLanding({ signedIn: true, destination: undefined, companion: false })).toEqual({ kind: "redirect", to: "/" });
    expect(loginLanding({ signedIn: true, destination: "//evil.example.com", companion: false })).toEqual({ kind: "redirect", to: "/" });
    expect(loginLanding({ signedIn: true, destination: "/chat/1", companion: false })).toEqual({ kind: "redirect", to: "/chat/1" });
  });
});
