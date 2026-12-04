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

export async function getAuthToken(): Promise<string | null> {
  try {
    const res = await authClient.getSession({ query: {} });
    const token = (res as any)?.data?.session?.token;
    return typeof token === "string" && token.length > 0 ? token : null;
  } catch {
    return null;
  }
}
