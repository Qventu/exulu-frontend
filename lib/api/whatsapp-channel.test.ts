import { describe, test, expect, vi, beforeEach } from "vitest";

const getToken = vi.fn();
vi.mock("@/lib/api/client", () => ({
  getUris: async () => ({ base: "https://b.example" }),
  getToken: () => getToken(),
}));

import { whatsappChannelApi, ChannelApiError } from "./whatsapp-channel";

const fetchMock = vi.fn();

const jsonResponse = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

beforeEach(() => {
  fetchMock.mockReset();
  getToken.mockReset();
  getToken.mockResolvedValue("jwt");
  vi.stubGlobal("fetch", fetchMock);
});

describe("whatsappChannelApi", () => {
  test("get encodes the agent id and sends the bearer token", async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, { channel: null }));
    await whatsappChannelApi.get("a/1");
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://b.example/agents/a%2F1/channels/whatsapp");
    expect(init.method).toBe("GET");
    expect(init.headers.Authorization).toBe("Bearer jwt");
  });

  test("save sends PUT with exactly the given body", async () => {
    const body = { enabled: true, config: { linkTtlDays: 7 } };
    fetchMock.mockResolvedValue(jsonResponse(200, { channel: {} }));
    await whatsappChannelApi.save("a1", body);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://b.example/agents/a1/channels/whatsapp");
    expect(init.method).toBe("PUT");
    expect(JSON.parse(init.body)).toEqual(body);
  });

  test("test and rotateVerifyToken POST to their routes", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { ok: true, detail: "d" }));
    await whatsappChannelApi.test("a1");
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { verifyToken: "v" }));
    await expect(whatsappChannelApi.rotateVerifyToken("a1")).resolves.toEqual({
      verifyToken: "v",
    });
    expect(fetchMock.mock.calls[0][0]).toBe(
      "https://b.example/agents/a1/channels/whatsapp/test",
    );
    expect(fetchMock.mock.calls[1][0]).toBe(
      "https://b.example/agents/a1/channels/whatsapp/verify-token",
    );
    expect(fetchMock.mock.calls[1][1].method).toBe("POST");
  });

  test("links returns the array inside the links field", async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, { links: [{ id: "l1" }] }));
    await expect(whatsappChannelApi.links("a1")).resolves.toEqual([{ id: "l1" }]);
    expect(fetchMock.mock.calls[0][0]).toBe(
      "https://b.example/agents/a1/channels/whatsapp/links",
    );
  });

  test("customerLinks, issueCode and unlink use the public-agents routes", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { available: true, links: [] }));
    await whatsappChannelApi.customerLinks("a/1");
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { code: "c" }));
    await whatsappChannelApi.issueCode("a/1");
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    await whatsappChannelApi.unlink("a/1", "l/1");
    expect(fetchMock.mock.calls.map((c) => [c[1].method, c[0]])).toEqual([
      ["GET", "https://b.example/public-agents/a%2F1/channels/whatsapp/links"],
      ["POST", "https://b.example/public-agents/a%2F1/channels/whatsapp/link-code"],
      ["DELETE", "https://b.example/public-agents/a%2F1/channels/whatsapp/links/l%2F1"],
    ]);
  });

  test("a 409 carries status, reason and the detail as message", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(409, { detail: "x", reason: "needs_credentials" }),
    );
    const err = await whatsappChannelApi.get("a1").catch((e) => e);
    expect(err).toBeInstanceOf(ChannelApiError);
    expect(err.status).toBe(409);
    expect(err.reason).toBe("needs_credentials");
    expect(err.message).toBe("x");
  });

  test("a 400 carries the offending field", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(400, { detail: "d", field: "config.linkTtlDays" }),
    );
    const err = await whatsappChannelApi.save("a1", {}).catch((e) => e);
    expect(err.status).toBe(400);
    expect(err.field).toBe("config.linkTtlDays");
  });

  test("a non-JSON 502 still rejects with status and a message", async () => {
    fetchMock.mockResolvedValue(new Response("<html>bad gateway</html>", { status: 502 }));
    const err = await whatsappChannelApi.get("a1").catch((e) => e);
    expect(err).toBeInstanceOf(ChannelApiError);
    expect(err.status).toBe(502);
    expect(err.message.length).toBeGreaterThan(0);
  });

  test("revokeLink and unlink resolve on 204 without reading a body", async () => {
    const res = new Response(null, { status: 204 });
    const json = vi.spyOn(res, "json");
    const text = vi.spyOn(res, "text");
    fetchMock.mockResolvedValue(res);
    await expect(whatsappChannelApi.revokeLink("a1", "l1")).resolves.toBeUndefined();
    await expect(whatsappChannelApi.unlink("a1", "l1")).resolves.toBeUndefined();
    expect(json).not.toHaveBeenCalled();
    expect(text).not.toHaveBeenCalled();
    expect(fetchMock.mock.calls[0][0]).toBe(
      "https://b.example/agents/a1/channels/whatsapp/links/l1",
    );
  });

  test("no token rejects with 401 and never calls fetch", async () => {
    getToken.mockResolvedValue(undefined);
    const err = await whatsappChannelApi.get("a1").catch((e) => e);
    expect(err).toBeInstanceOf(ChannelApiError);
    expect(err.status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
