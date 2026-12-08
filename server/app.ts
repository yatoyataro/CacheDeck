import { Hono } from "hono";
import { cors } from "hono/cors";
import { getEnv } from "./env.js";
import { AppError, createRequestId, logError, logInfo, logWarn } from "./logger.js";
import { healthRoutes } from "./routes/health.js";
import { profileRoutes } from "./routes/profile.js";
import { deckRoutes } from "./routes/decks.js";
import { cardRoutes } from "./routes/cards.js";
import { uploadRoutes } from "./routes/upload.js";
import { statsRoutes } from "./routes/stats.js";
import { shareRoutes } from "./routes/shares.js";
import { ogRoutes } from "./routes/og.js";

const app = new Hono().basePath("/api");

function getAllowedOrigins(): Set<string> {
  const origins = new Set<string>([
    "https://cachedeck.vercel.app",
  ]);
  if (process.env.VERCEL_URL) {
    origins.add(`https://${process.env.VERCEL_URL}`);
  }
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) {
    origins.add(`https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`);
  }
  if (process.env.ALLOWED_ORIGINS) {
    for (const o of process.env.ALLOWED_ORIGINS.split(",")) {
      const trimmed = o.trim();
      if (trimmed) origins.add(trimmed);
    }
  }
  return origins;
}

// Request ID, structured request logging, and security headers on all API responses
app.use("*", async (c, next) => {
  const requestId = createRequestId(c.req.header("x-vercel-id") || c.req.header("x-request-id"));
  c.set("requestId", requestId);
  const startMs = Date.now();

  await next();

  c.header("X-Request-Id", requestId);
  c.header("X-Content-Type-Options", "nosniff");
  c.header("X-Frame-Options", "DENY");
  c.header("Referrer-Policy", "strict-origin-when-cross-origin");
  if (
    c.req.method === "GET" &&
    !c.req.path.startsWith("/api/shares/public/") &&
    c.req.path !== "/api/health" &&
    !c.res.headers.has("Cache-Control")
  ) {
    c.header("Cache-Control", "private, no-cache");
  }

  const status = c.res.status;
  const path = c.req.path;
  if (path !== "/api/health" || status >= 400) {
    const meta = {
      requestId,
      method: c.req.method,
      path,
      status,
      durationMs: Date.now() - startMs,
      userId: c.get("user")?.id ?? null,
    };
    if (status >= 500) {
      logWarn("api.request_5xx", meta);
    } else if (status >= 400) {
      logWarn("api.request_4xx", meta);
    } else {
      logInfo("api.request", meta);
    }
  }
});

// Strict CORS allowlist
app.use(
  "*",
  cors({
    origin: (origin) => {
      if (!origin) return "";
      const { isProd } = getEnv();
      if (!isProd && (origin.startsWith("http://localhost:") || origin.startsWith("http://127.0.0.1:"))) {
        return origin;
      }
      if (getAllowedOrigins().has(origin)) {
        return origin;
      }
      return "";
    },
    allowMethods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowHeaders: ["Content-Type", "Authorization"],
    credentials: true,
    maxAge: 86400,
  })
);

// In-memory rate limiter with periodic pruning for AI upload routes
const aiRateBuckets = new Map<string, { count: number; resetAt: number }>();

app.use("/upload/*", async (c, next) => {
  if (c.req.method !== "POST") return next();
  const now = Date.now();
  if (aiRateBuckets.size > 500) {
    for (const [k, v] of aiRateBuckets.entries()) {
      if (now > v.resetAt) aiRateBuckets.delete(k);
    }
  }

  const key =
    c.req.header("x-real-ip") ||
    c.req.header("x-forwarded-for")?.split(",")[0]?.trim() ||
    "local";
  const windowMs = 5 * 60 * 1000;
  const maxRequests = 25;

  const entry = aiRateBuckets.get(key);
  if (!entry || now > entry.resetAt) {
    aiRateBuckets.set(key, { count: 1, resetAt: now + windowMs });
  } else {
    entry.count += 1;
    if (entry.count > maxRequests) {
      return c.json(
        { error: "Rate limit exceeded for AI processing. Please wait a few minutes and try again." },
        429
      );
    }
  }
  return next();
});

// Global request-body cap for JSON routes. Prevents small requests from
// expanding into huge allocations during zod validation (memory-exhaustion DoS).
// /upload/* is exempt — it's multipart with its own 20 MB file limit enforced
// after parsing. 2.5 MB covers deck import (2 MB content cap) with headroom.
app.use("*", async (c, next) => {
  if (["POST", "PUT", "PATCH"].includes(c.req.method) && !c.req.path.startsWith("/api/upload/")) {
    const contentLength = Number(c.req.header("content-length") || 0);
    if (contentLength > 2.5 * 1024 * 1024) {
      return c.json(
        { error: "Request body too large.", code: "PAYLOAD_TOO_LARGE", retryable: false },
        413
      );
    }
  }
  return next();
});

// Mount route modules
app.route("/", healthRoutes);
app.route("/", profileRoutes);
app.route("/", deckRoutes);
app.route("/", cardRoutes);
app.route("/", uploadRoutes);
app.route("/", statsRoutes);
app.route("/", shareRoutes);
app.route("/", ogRoutes);

app.notFound((c) => {
  const requestId = c.get("requestId") || createRequestId();
  c.header("X-Request-Id", requestId);
  return c.json({ error: "API route not found", code: "NOT_FOUND", requestId, retryable: false }, 404);
});

app.onError((err, c) => {
  const { isProd } = getEnv();
  const requestId = c.get("requestId") || createRequestId();
  c.header("X-Request-Id", requestId);

  if (err instanceof AppError) {
    logError("api.app_error", err, {
      requestId,
      method: c.req.method,
      path: c.req.path,
    });
    return c.json(
      {
        error: err.message,
        code: err.code,
        stage: err.stage,
        requestId,
        retryable: err.retryable,
      },
      err.status as any
    );
  }

  const status = (err as { status?: number })?.status || 500;
  logError("api.unhandled_error", err, {
    requestId,
    method: c.req.method,
    path: c.req.path,
    status,
  });

  return c.json(
    {
      error: isProd && status >= 500 ? "Internal server error" : err.message || "Internal server error",
      code: status >= 500 ? "INTERNAL_ERROR" : "REQUEST_ERROR",
      requestId,
      retryable: status >= 500,
    },
    status as any
  );
});

export default app;
