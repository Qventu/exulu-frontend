import { describe, expect, test } from "vitest";

import { externalReleaseBlocker } from "./external-release";

describe("externalReleaseBlocker", () => {
  test("needs a team", () => {
    expect(externalReleaseBlocker({ externalAccess: true, authMode: "regular", rightsMode: "roles", teamCount: 2 })).toBe("needs_team");
    expect(externalReleaseBlocker({ externalAccess: true, authMode: "regular", rightsMode: "teams", teamCount: 0 })).toBe("needs_team");
    expect(externalReleaseBlocker({ externalAccess: true, authMode: "regular", rightsMode: "teams", teamCount: 1 })).toBeNull();
    expect(externalReleaseBlocker({ externalAccess: false, authMode: "regular", rightsMode: "private", teamCount: 0 })).toBeNull();
    expect(externalReleaseBlocker({ externalAccess: undefined, authMode: "regular", rightsMode: "private", teamCount: 0 })).toBeNull();
  });

  test("a share that is not a login share is never blocked: its payload clears the flag", () => {
    expect(externalReleaseBlocker({ externalAccess: true, authMode: "public", rightsMode: "public", teamCount: 0 })).toBeNull();
  });
});
