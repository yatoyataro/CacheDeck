import { Hono } from "hono";
import { cors } from "hono/cors";
import { getEnv } from "./env.js";
import { healthRoutes } from "./routes/health.js";
import { profileRoutes } from "./routes/profile.js";
import { deckRoutes } from "./routes/decks.js";
import { cardRoutes } from "./routes/cards.js";
import { uploadRoutes } from "./routes/upload.js";
import { statsRoutes } from "./routes/stats.js";
import { shareRoutes } from "./routes/shares.js";

const app = new Hono().basePath("/api");

function getAllowedOrigins(): Set<string> {
  const origins = new Set<string>([
    "https://larahbigdeck.vercel.app",
    "https://larah-big-deck.vercel.app",
    "https://larahcachedeck.vercel.app",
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

// Security headers on all API responses
app.use("*", async (c, next) => {
  await next();
  c.header("X-Content-Type-Options", "nosniff");
  c.header("X-Frame-Options", "DENY");
  c.header("Referrer-Policy", "strict-origin-when-cross-origin");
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

// Mount route modules
app.route("/", healthRoutes);
app.route("/", profileRoutes);
app.route("/", deckRoutes);
app.route("/", cardRoutes);
app.route("/", uploadRoutes);
app.route("/", statsRoutes);
app.route("/", shareRoutes);

app.notFound((c) => {
  return c.json({ error: "API route not found" }, 404);
});

app.onError((err, c) => {
  const { isProd } = getEnv();
  console.error("API error:", err);
  const status = (err as { status?: number })?.status || 500;
  return c.json(
    {
      error: isProd && status >= 500 ? "Internal server error" : err.message || "Internal server error",
    },
    status as any
  );
});

export default app;
