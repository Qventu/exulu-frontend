import { describe, expect, test } from "vitest";
import { isCompanionAuthAction } from "./auth-actions";

describe("isCompanionAuthAction", () => {
  test.each([
    ["GET", "/api/auth/csrf"],
    ["GET", "/api/auth/session"],
    ["GET", "/api/auth/providers"],
    ["GET", "/api/auth/error"],
    ["GET", "/api/auth/signout"],
    ["POST", "/api/auth/signout"],
    ["POST", "/api/auth/callback/credentials"],
    ["POST", "/api/auth/_log"],
  ])("%s %s is allowed", (m, p) => expect(isCompanionAuthAction(m, p)).toBe(true));

  test.each([
    ["POST", "/api/auth/signin/email"],
    ["GET", "/api/auth/signin/google"],
    ["GET", "/api/auth/callback/google"],
    ["GET", "/api/auth/callback/azure-ad"],
    ["GET", "/api/auth/signin"],
    ["POST", "/api/auth/callback/email"],
    ["GET", "/api/auth/callback/credentials"],
    ["POST", "/api/auth/csrf"],
    ["GET", "/api/auth/session/"],
    ["GET", "/api/auth/other"],
  ])("%s %s is closed", (m, p) => expect(isCompanionAuthAction(m, p)).toBe(false));
});
