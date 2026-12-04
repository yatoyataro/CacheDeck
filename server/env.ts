import { resolve } from "node:path";
import dotenv from "dotenv";

let loaded = false;

export function loadEnvOnce() {
  if (loaded) return;
  loaded = true;
  // In local dev, load .env.local then .env; in Vercel serverless, process.env is already populated.
  if (process.env.VERCEL !== "1") {
    dotenv.config({ path: resolve(process.cwd(), ".env.local") });
    dotenv.config({ path: resolve(process.cwd(), ".env") });
  }
}

loadEnvOnce();

function cleanEnv(value?: string): string {
  const trimmed = (value || "").trim();
  if (
    trimmed.length >= 2 &&
    ((trimmed.startsWith('"') && trimmed.endsWith('"')) ||
      (trimmed.startsWith("'") && trimmed.endsWith("'")))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

export function getEnv() {
  loadEnvOnce();
  const authBaseUrl = cleanEnv(process.env.NEON_AUTH_BASE_URL) || cleanEnv(process.env.VITE_NEON_AUTH_URL);
  const jwksUrl =
    cleanEnv(process.env.NEON_AUTH_JWKS_URL) ||
    (authBaseUrl ? `${authBaseUrl.replace(/\/$/, "")}/.well-known/jwks.json` : "");

  return {
    databaseUrl: cleanEnv(process.env.DATABASE_URL),
    authBaseUrl: authBaseUrl.replace(/\/$/, ""),
    jwksUrl,
    s3Endpoint: cleanEnv(process.env.AWS_ENDPOINT_URL_S3),
    s3AccessKeyId: cleanEnv(process.env.AWS_ACCESS_KEY_ID),
    s3SecretAccessKey: cleanEnv(process.env.AWS_SECRET_ACCESS_KEY),
    s3Region: cleanEnv(process.env.AWS_REGION) || "ap-southeast-1",
    s3Bucket: cleanEnv(process.env.NEON_STORAGE_BUCKET) || "deck-uploads",
    nvidiaApiKey: cleanEnv(process.env.NVIDIA_API_KEY),
    nvidiaBaseUrl: (cleanEnv(process.env.NVIDIA_NIM_BASE_URL) || "https://integrate.api.nvidia.com/v1").replace(/\/$/, ""),
    nvidiaDefaultModel: cleanEnv(process.env.NVIDIA_NIM_MODEL) || "nvidia/nemotron-3.5-lightning-30b-a3b",
    isProd: process.env.NODE_ENV === "production" || process.env.VERCEL === "1",
  };
}
