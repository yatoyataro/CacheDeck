import { Hono } from "hono";
import { getDb } from "../db.js";
import { getEnv } from "../env.js";

export const healthRoutes = new Hono();

healthRoutes.get("/health", async (c) => {
  const env = getEnv();
  let postgresOk = false;

  try {
    const db = getDb();
    const res = await db`SELECT 1 AS ok`;
    postgresOk = Array.isArray(res) && res.length > 0;
  } catch (err) {
    console.error("Health check Postgres error:", err instanceof Error ? err.message : err);
  }

  const authConfigured = Boolean(env.authBaseUrl && env.jwksUrl);
  const storageConfigured = Boolean(env.s3Endpoint && env.s3AccessKeyId && env.s3SecretAccessKey);
  const aiConfigured = Boolean(env.nvidiaApiKey);

  // Full diagnostics go to logs only — the public endpoint must not disclose
  // which backing services are configured (free recon for attackers).
  console.log("health.check", {
    postgresOk,
    authConfigured,
    storageConfigured,
    aiConfigured,
  });

  return c.json(
    {
      status: postgresOk ? "ok" : "degraded",
      app: "CacheDeck",
      timestamp: new Date().toISOString(),
    },
    postgresOk ? 200 : 503
  );
});
