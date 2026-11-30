import { describe, expect, it } from "vitest";

import type { ChannelView } from "@/lib/api/whatsapp-channel";

import {
  enableRefusalKey,
  formFrom,
  hasUsableSecrets,
  lockReason,
  saveBody,
  validate,
  type ChannelForm,
} from "./channels-model";

const channel = (over: Partial<ChannelView> = {}): ChannelView => ({
  id: "c1",
  agent: "a1",
  type: "whatsapp",
  enabled: false,
  config: {
    phoneNumberId: "123456",
    displayNumber: "+49 170 1234567",
    linkTtlDays: 14,
    sessionIdleHours: 12,
    locale: "en",
    texts: { welcome: "Hi" },
  },
  hasSecrets: true,
  needsCredentials: false,
  configInvalid: false,
  ...over,
});

const valid = (over: Partial<ChannelForm> = {}): ChannelForm => ({
  ...formFrom(null),
  phoneNumberId: "123",
  displayNumber: "+49 170 1",
  accessToken: "tok",
  appSecret: "sec",
  ...over,
});

describe("formFrom", () => {
  it("gives defaults for a new channel", () => {
    expect(formFrom(null)).toEqual({
      phoneNumberId: "",
      displayNumber: "",
      linkTtlDays: "7",
      sessionIdleHours: "8",
      locale: "de",
      accessToken: "",
      appSecret: "",
    });
  });

  it("never carries a secret from an existing channel", () => {
    const f = formFrom(channel());
    expect(f.accessToken).toBe("");
    expect(f.appSecret).toBe("");
    expect(f.phoneNumberId).toBe("123456");
    expect(f.linkTtlDays).toBe("14");
    expect(f.sessionIdleHours).toBe("12");
    expect(f.locale).toBe("en");
  });
});

describe("validate", () => {
  it("is empty for a valid form", () => {
    expect(validate(valid(), null)).toEqual({});
  });

  it("flags the phone number id", () => {
    expect(validate(valid({ phoneNumberId: "" }), null).phoneNumberId).toBeTruthy();
    expect(validate(valid({ phoneNumberId: "12a" }), null).phoneNumberId).toBeTruthy();
    expect(validate(valid({ phoneNumberId: "1".repeat(33) }), null).phoneNumberId).toBeTruthy();
    expect(validate(valid({ phoneNumberId: "1".repeat(32) }), null).phoneNumberId).toBeUndefined();
  });

  it("requires a display number with a digit", () => {
    expect(validate(valid({ displayNumber: "" }), null).displayNumber).toBeTruthy();
    expect(validate(valid({ displayNumber: "abc" }), null).displayNumber).toBeTruthy();
  });

  it("limits the link lifetime to whole days 1-365", () => {
    for (const v of ["0", "366", "1.5", "", "x"]) {
      expect(validate(valid({ linkTtlDays: v }), null).linkTtlDays).toBeTruthy();
    }
    expect(validate(valid({ linkTtlDays: "365" }), null).linkTtlDays).toBeUndefined();
    expect(validate(valid({ linkTtlDays: "1" }), null).linkTtlDays).toBeUndefined();
  });

  it("limits the session idle time to whole hours 1-168", () => {
    for (const v of ["0", "169", "2.5", ""]) {
      expect(validate(valid({ sessionIdleHours: v }), null).sessionIdleHours).toBeTruthy();
    }
    expect(validate(valid({ sessionIdleHours: "168" }), null).sessionIdleHours).toBeUndefined();
  });

  it("requires both secrets on a channel without stored secrets", () => {
    const e = validate(valid({ accessToken: "", appSecret: "" }), null);
    expect(e.accessToken).toBeTruthy();
    expect(e.appSecret).toBeTruthy();
    const e2 = validate(
      valid({ accessToken: "", appSecret: "" }),
      channel({ hasSecrets: false }),
    );
    expect(e2.accessToken).toBeTruthy();
    expect(e2.appSecret).toBeTruthy();
  });

  it("does not require secrets when they are stored", () => {
    const e = validate(valid({ accessToken: "", appSecret: "" }), channel());
    expect(e.accessToken).toBeUndefined();
    expect(e.appSecret).toBeUndefined();
  });

  it("requires both secrets when the stored ones can no longer be read", () => {
    const e = validate(
      valid({ accessToken: "", appSecret: "  " }),
      channel({ hasSecrets: true, needsCredentials: true }),
    );
    expect(e.accessToken).toBe("required");
    expect(e.appSecret).toBe("required");
  });
});

describe("hasUsableSecrets", () => {
  it("is true only for stored secrets that can be read", () => {
    expect(hasUsableSecrets(null)).toBe(false);
    expect(hasUsableSecrets(channel({ hasSecrets: false }))).toBe(false);
    expect(hasUsableSecrets(channel({ hasSecrets: true, needsCredentials: true }))).toBe(false);
    expect(hasUsableSecrets(channel())).toBe(true);
  });
});

describe("saveBody", () => {
  it("omits secrets when both are empty and sends numbers as numbers", () => {
    const body = saveBody(valid({ accessToken: "", appSecret: "" }), {});
    expect(body).toEqual({
      config: {
        phoneNumberId: "123",
        displayNumber: "+49 170 1",
        linkTtlDays: 7,
        sessionIdleHours: 8,
        locale: "de",
        texts: {},
      },
    });
    expect("secrets" in body).toBe(false);
  });

  it("sends only the filled secret", () => {
    expect(saveBody(valid({ appSecret: "" }), {}).secrets).toEqual({ accessToken: "tok" });
    expect(saveBody(valid({ accessToken: "" }), {}).secrets).toEqual({ appSecret: "sec" });
    expect(saveBody(valid(), {}).secrets).toEqual({ accessToken: "tok", appSecret: "sec" });
  });

  it("trims both secrets", () => {
    expect(saveBody(valid({ accessToken: " abc \n", appSecret: "\tdef " }), {}).secrets).toEqual({
      accessToken: "abc",
      appSecret: "def",
    });
  });

  it("omits a secret that is empty after trimming", () => {
    const body = saveBody(valid({ accessToken: "   ", appSecret: "\n" }), {});
    expect("secrets" in body).toBe(false);
    expect(saveBody(valid({ accessToken: "   " }), {}).secrets).toEqual({ appSecret: "sec" });
  });

  it("sends the loaded reply texts back unchanged so a save does not reset them", () => {
    const texts = { welcome: "Hi", linked: "Done" };
    expect(saveBody(valid(), texts).config.texts).toEqual(texts);
  });
});

describe("enableRefusalKey", () => {
  it("maps all six reasons", () => {
    for (const r of [
      "not_entitled",
      "guest_access_off",
      "guest_mode_not_regular",
      "needs_credentials",
      "invalid_config",
      "link_url_not_configured",
    ]) {
      expect(enableRefusalKey(r)).toBe(r);
    }
  });

  it("falls back to unknown", () => {
    expect(enableRefusalKey(undefined)).toBe("unknown");
    expect(enableRefusalKey("x")).toBe("unknown");
  });
});

describe("lockReason", () => {
  it("puts the entitlement first", () => {
    expect(
      lockReason({ entitled: false, canEnable: { ok: false, reason: "guest_access_off" } }),
    ).toBe("notEntitled");
  });

  it("returns the guest reason, or null when usable", () => {
    expect(
      lockReason({ entitled: true, canEnable: { ok: false, reason: "guest_mode_not_regular" } }),
    ).toBe("guest_mode_not_regular");
    expect(lockReason({ entitled: true, canEnable: { ok: true } })).toBeNull();
    expect(lockReason({ entitled: true, canEnable: null })).toBeNull();
  });
});
