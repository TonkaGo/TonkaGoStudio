// Browser side of the WebAuthn ceremonies: fetch server options,
// run navigator.credentials, post the attestation/assertion back.
// The server verifies everything; this helper only translates.
import { apiFetch, apiJson } from "../../api/client";

// --- base64url helpers (WebAuthn uses unpadded base64url) ---

function b64urlToBuffer(value: string): ArrayBuffer {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(padded + "=".repeat((4 - (padded.length % 4)) % 4));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

function bufferToB64url(buffer: ArrayBuffer | null): string {
  if (!buffer) return "";
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

interface CredentialJSON {
  id: string;
  rawId: string;
  type: string;
  response: Record<string, string>;
  transports?: string[];
}

function credentialToJSON(credential: PublicKeyCredential): CredentialJSON {
  const response = credential.response as AuthenticatorAttestationResponse | AuthenticatorAssertionResponse;
  const payload: CredentialJSON = {
    id: credential.id,
    rawId: bufferToB64url(credential.rawId),
    type: credential.type,
    response: {
      clientDataJSON: bufferToB64url(response.clientDataJSON),
    },
  };
  if (response instanceof AuthenticatorAttestationResponse) {
    payload.response.attestationObject = bufferToB64url(response.attestationObject);
  } else if (response instanceof AuthenticatorAssertionResponse) {
    payload.response.authenticatorData = bufferToB64url(response.authenticatorData);
    payload.response.signature = bufferToB64url(response.signature);
    if (response.userHandle) {
      payload.response.userHandle = bufferToB64url(response.userHandle);
    }
  }
  const transports = (credential as unknown as { getTransports?: () => string[] }).getTransports?.();
  if (transports) payload.transports = transports;
  return payload;
}

// Core sends the WebAuthn envelope under options.publicKey.
// Keep support for the unwrapped form returned by earlier integrations.
function decodeChallenge(options: Record<string, unknown>): Record<string, unknown> {
  const source = (options.publicKey ?? options) as Record<string, unknown>;
  if (typeof source.challenge !== "string" || !source.challenge) {
    throw new TypeError("Missing WebAuthn challenge");
  }
  return { ...source, challenge: b64urlToBuffer(source.challenge) };
}

export function decodeCreationOptions(options: Record<string, unknown>): PublicKeyCredentialCreationOptions {
  const decoded = decodeChallenge(options);
  const user = decoded.user as Record<string, unknown> | undefined;
  if (user && typeof user.id === "string") {
    decoded.user = { ...user, id: b64urlToBuffer(user.id) };
  }
  const exclude = decoded.excludeCredentials as Array<Record<string, unknown>> | undefined;
  if (Array.isArray(exclude)) {
    decoded.excludeCredentials = exclude.map((entry) => ({
      ...entry,
      id: typeof entry.id === "string" ? b64urlToBuffer(entry.id) : entry.id,
    }));
  }
  return decoded as unknown as PublicKeyCredentialCreationOptions;
}

export function decodeRequestOptions(options: Record<string, unknown>): PublicKeyCredentialRequestOptions {
  const decoded = decodeChallenge(options);
  const allow = decoded.allowCredentials as Array<Record<string, unknown>> | undefined;
  if (Array.isArray(allow)) {
    decoded.allowCredentials = allow.map((entry) => ({
      ...entry,
      id: typeof entry.id === "string" ? b64urlToBuffer(entry.id) : entry.id,
    }));
  }
  return decoded as unknown as PublicKeyCredentialRequestOptions;
}

export function passkeysSupported(): boolean {
  return typeof window !== "undefined" && "PublicKeyCredential" in window;
}

// registerPasskey runs one registration ceremony and returns the
// stored credential info from the server response.
export async function registerPasskey(csrfToken: string, name: string): Promise<unknown> {
  if (!passkeysSupported()) throw new Error("passkeys_unsupported");
  const begun = await apiJson<{ options: Record<string, unknown> }>(
    "/auth/me/passkeys/register/begin",
    { method: "POST", body: JSON.stringify({}) },
    csrfToken,
  );
  const credential = await navigator.credentials.create({
    publicKey: decodeCreationOptions(begun.options),
  });
  if (!credential) throw new Error("passkey_cancelled");
  const body = await apiFetch("/auth/me/passkeys/register/finish", {
    method: "POST",
    body: JSON.stringify({ name, credential: credentialToJSON(credential as PublicKeyCredential) }),
  }, csrfToken);
  return body;
}

// loginWithPasskey runs one assertion ceremony. username scopes the
// ceremony when given (pending 2FA / known user), otherwise the
// authenticator answers discoverably.
export async function loginWithPasskey(username: string): Promise<Response> {
  if (!passkeysSupported()) throw new Error("passkeys_unsupported");
  const begun = await apiJson<{ options: Record<string, unknown> }>("/auth/passkey/login/begin", {
    method: "POST",
    body: JSON.stringify(username ? { username } : {}),
  });
  const credential = await navigator.credentials.get({
    publicKey: decodeRequestOptions(begun.options),
  });
  if (!credential) throw new Error("passkey_cancelled");
  return apiFetch("/auth/passkey/login/finish", {
    method: "POST",
    body: JSON.stringify({ credential: credentialToJSON(credential as PublicKeyCredential) }),
  });
}
