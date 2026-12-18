import { afterEach, describe, expect, it } from "vitest";

import { signPersonalToken } from "./sign-personal-token";

function claims(token: string) {
  return JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString());
}

describe("signPersonalToken", () => {
  const before = process.env.PERSONAL_TOKEN_MAX_AGE_DAYS;
  afterEach(() => {
    if (before === undefined) delete process.env.PERSONAL_TOKEN_MAX_AGE_DAYS;
    else process.env.PERSONAL_TOKEN_MAX_AGE_DAYS = before;
  });

  it("expires 90 days after issue by default", async () => {
    delete process.env.PERSONAL_TOKEN_MAX_AGE_DAYS;
    const c = claims(await signPersonalToken({ id: "1" }, "test-secret"));
    expect(c.id).toBe("1");
    expect(c.exp - c.iat).toBe(90 * 86400);
  });

  it("honours an override", async () => {
    process.env.PERSONAL_TOKEN_MAX_AGE_DAYS = "30";
    const c = claims(await signPersonalToken({ id: "1" }, "test-secret"));
    expect(c.exp - c.iat).toBe(30 * 86400);
  });

  it("still signs when the env value is garbage", async () => {
    process.env.PERSONAL_TOKEN_MAX_AGE_DAYS = "1e21";
    const c = claims(await signPersonalToken({ id: "1" }, "test-secret"));
    expect(c.exp - c.iat).toBe(90 * 86400);
  });
});
