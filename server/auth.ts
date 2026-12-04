import type { Context, Next } from "hono";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { getEnv } from "./env.js";

export interface AuthUser {
  id: string;
  email: string | null;
  name: string | null;
}

declare module "hono" {
  interface ContextVariableMap {
    user: AuthUser | null;
    requestId: string;
  }
}

let cachedJwksUrl = "";
let cachedJwks: ReturnType<typeof createRemoteJWKSet> | null = null;

function getJwks(jwksUrl: string) {
  if (cachedJwks && cachedJwksUrl === jwksUrl) {
    return cachedJwks;
  }
  cachedJwksUrl = jwksUrl;
  cachedJwks = createRemoteJWKSet(new URL(jwksUrl));
  return cachedJwks;
}

async function verifyJwtToken(token: string): Promise<AuthUser | null> {
  const { jwksUrl, authBaseUrl } = getEnv();
  if (!jwksUrl || !authBaseUrl) return null;

  // Only attempt JWKS verification for 3-part JWS tokens
  if (token.split(".").length !== 3) return null;

  try {
    const jwks = getJwks(jwksUrl);
    const origin = new URL(authBaseUrl).origin;
    const { payload } = await jwtVerify(token, jwks, {
      issuer: [origin, authBaseUrl],
    });

    if (!payload.sub || typeof payload.sub !== "string") {
      return null;
    }

    return {
      id: payload.sub,
      email: typeof payload.email === "string" ? payload.email : null,
      name: typeof payload.name === "string" ? payload.name : null,
    };
  } catch {
    return null;
  }
}

async function verifySessionWithNeonAuth(authHeader?: string, cookieHeader?: string): Promise<AuthUser | null> {
  const { authBaseUrl } = getEnv();
  if (!authBaseUrl) return null;

  const headers: Record<string, string> = {};
  if (authHeader) headers.authorization = authHeader;
  if (cookieHeader) headers.cookie = cookieHeader;
  if (!headers.authorization && !headers.cookie) return null;

  try {
    const res = await fetch(`${authBaseUrl}/get-session`, {
      method: "GET",
      headers,
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      user?: { id?: string; email?: string; name?: string };
      session?: { userId?: string };
    } | null;

    const userId = data?.user?.id || data?.session?.userId;
    if (!userId) return null;

    return {
      id: userId,
      email: data?.user?.email ?? null,
      name: data?.user?.name ?? null,
    };
  } catch {
    return null;
  }
}

export async function resolveAuthUser(c: Context): Promise<AuthUser | null> {
  const authHeader = c.req.header("authorization");
  const cookieHeader = c.req.header("cookie");

  if (authHeader && authHeader.startsWith("Bearer ")) {
    const token = authHeader.slice(7).trim();
    if (token) {
      const jwtUser = await verifyJwtToken(token);
      if (jwtUser) return jwtUser;
    }
  }

  return verifySessionWithNeonAuth(authHeader, cookieHeader);
}

export async function requireAuth(c: Context, next: Next) {
  const user = await resolveAuthUser(c);
  if (!user) {
    return c.json({ error: "Unauthorized. Please sign in to continue." }, 401);
  }
  c.set("user", user);
  await next();
}

export async function optionalAuth(c: Context, next: Next) {
  const user = await resolveAuthUser(c);
  c.set("user", user);
  await next();
}
