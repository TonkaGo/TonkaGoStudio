import { expect, spyOn, test } from "bun:test";
import { useAuthStore } from "../src/studio/auth/authStore";

test("HTTP 200 with an outstanding passkey challenge never opens a session", async () => {
  const request = spyOn(globalThis, "fetch").mockResolvedValue(Response.json({
    status: "two_factor_required", methods: ["webauthn"], email_hint: "",
  }));
  const original = useAuthStore.getState();
  try {
    expect(await original.login("editor", "")).toBe("two_factor");
    const pending = useAuthStore.getState();
    expect(pending.pendingTwoFactor?.methods).toEqual(["webauthn"]);
    expect(pending.user).toBeNull();
    expect(pending.csrfToken).toBeNull();
  } finally {
    request.mockRestore();
    useAuthStore.setState(original, true);
  }
});
