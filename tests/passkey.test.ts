import { expect, test } from "bun:test";
import { decodeCreationOptions, decodeRequestOptions } from "../src/studio/auth/passkey";

test("Core registration options decode binary fields and preserve the RP domain", () => {
  const publicKey = {
    challenge: "-_8",
    user: { id: "AQI" },
    rp: { id: "example.org" },
    excludeCredentials: [{ id: "Aw" }],
  };
  const options = decodeCreationOptions({ publicKey });
  expect(options.challenge).toEqual(new Uint8Array([251, 255]).buffer);
  expect(options.user.id).toEqual(new Uint8Array([1, 2]).buffer);
  expect(options.rp.id).toBe("example.org");
  expect(options.excludeCredentials?.[0].id).toEqual(new Uint8Array([3]).buffer);
  expect(publicKey.user.id).toBe("AQI");
});

test("assertions support nested and flat options without changing server policy", () => {
  const publicKey = { challenge: "AQ", allowCredentials: [{ id: "Ag" }], userVerification: "required" };
  for (const input of [publicKey, { publicKey }]) {
    const options = decodeRequestOptions(input);
    expect(options.challenge).toEqual(new Uint8Array([1]).buffer);
    expect(options.allowCredentials?.[0].id).toEqual(new Uint8Array([2]).buffer);
    expect(options.userVerification).toBe("required");
  }
  expect(() => decodeRequestOptions({ publicKey: {} })).toThrow();
});
