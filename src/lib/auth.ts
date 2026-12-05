import { createAuthClient } from "@neon/auth";
import { BetterAuthReactAdapter } from "@neon/auth/react/adapters";

const neonAuthUrl = import.meta.env.VITE_NEON_AUTH_URL as string | undefined;

if (!neonAuthUrl) {
  console.warn("VITE_NEON_AUTH_URL is not configured. Authentication will be unavailable.");
}

export const authClient = createAuthClient(neonAuthUrl || "", {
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
    const payload = JSON.parse(atob(parts[1].replace(/-/g, "+").replace(/_/g, "/")));
    if (typeof payload?.exp === "number") {
      return payload.exp * 1000 - 30_000;
    }
  } catch {
    return null;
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
      const res = await authClient.getSession({ query: {} });
      const token = (res as any)?.data?.session?.token;
      if (typeof token === "string" && token.length > 0) {
        cachedToken = token;
        tokenExpiresAt = parseJwtExpiryMs(token) ?? Date.now() + 55_000;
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
