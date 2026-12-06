import { randomDeviceId } from "./device";

const UUID_V4 =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe("randomDeviceId", () => {
  it("returns a v4 UUID", () => {
    expect(randomDeviceId()).toMatch(UUID_V4);
  });

  it("still works where crypto.randomUUID is missing (plain http)", () => {
    const original = crypto.randomUUID;
    // Simulate an insecure context, like a phone on http://192.168.x.x.
    Object.defineProperty(crypto, "randomUUID", {
      value: undefined,
      configurable: true,
    });
    try {
      const a = randomDeviceId();
      const b = randomDeviceId();
      expect(a).toMatch(UUID_V4);
      expect(a).not.toBe(b);
    } finally {
      Object.defineProperty(crypto, "randomUUID", {
        value: original,
        configurable: true,
      });
    }
  });
});
