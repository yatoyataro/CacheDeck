import { createAuthClient } from "@neon/auth";
import { BetterAuthReactAdapter } from "@neon/auth/react/adapters";

const neonAuthUrl = (import.meta.env.VITE_NEON_AUTH_URL as string | undefined)?.replace(/\/$/, "") || "";

if (!neonAuthUrl) {
  console.warn("VITE_NEON_AUTH_URL is not configured. Authentication will be unavailable.");
}

export const authClient = createAuthClient(neonAuthUrl, {
  adapter: BetterAuthReactAdapter({
    fetchOptions: {
      credentials: "include",
    },
  }),
});

let cachedToken: string | null = null;
let tokenExpiresAt = 0;
let inFlightToken: Promise<string | null> | null = null;

function parseJwtExpiryMs(token: string): number | null {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  try {
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const payload = JSON.parse(atob(base64 + "=".repeat((4 - (base64.length % 4)) % 4)));
    if (typeof payload?.exp === "number") {
      return payload.exp * 1000 - 30_000;
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Fetch the session JWT from the Neon Auth /token endpoint.
 *
 * IMPORTANT: this must be the 3-part JWT from /token — NOT the opaque
 * `session.token` string returned by /get-session. The API server only accepts
 * real JWS tokens (it verifies them against the auth JWKS); the opaque
 * get-session token is rejected there, and the session cookie itself is set on
 * the auth domain so it never reaches the app API cross-origin.
 */
async function fetchSessionJwt(): Promise<string | null> {
  if (!neonAuthUrl) return null;
  const res = await fetch(`${neonAuthUrl}/token`, {
    method: "GET",
    credentials: "include",
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) return null;

  const contentType = res.headers.get("content-type") || "";
  let candidate: unknown = null;
  if (contentType.includes("application/json")) {
    const data = (await res.json().catch(() => null)) as any;
    candidate = data?.token ?? data?.accessToken ?? data?.id_token ?? null;
  } else {
    candidate = (await res.text()).trim();
  }

  // Only accept a real 3-part JWT; an opaque token is useless as a Bearer here
  if (typeof candidate === "string" && candidate.split(".").length === 3 && candidate.length > 20) {
    return candidate;
  }
  return null;
}

export function clearAuthTokenCache(): void {
  cachedToken = null;
  tokenExpiresAt = 0;
}

export async function getAuthToken(): Promise<string | null> {
  const now = Date.now();
  if (cachedToken && tokenExpiresAt > now) {
    return cachedToken;
  }

  if (inFlightToken) {
    return inFlightToken;
  }

  inFlightToken = (async () => {
    try {
      const token = await fetchSessionJwt();
      if (token) {
        cachedToken = token;
        tokenExpiresAt = parseJwtExpiryMs(token) ?? Date.now() + 60_000;
        return token;
      }
      clearAuthTokenCache();
      return null;
    } catch {
      return null;
    } finally {
      inFlightToken = null;
    }
  })();

  return inFlightToken;
}
