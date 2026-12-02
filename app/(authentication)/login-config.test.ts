import { describe, expect, test } from "vitest";

import { loginConfigFor } from "./login-config";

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
    expect(typeof c.microsoft_enabled).toBe("boolean");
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
