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

export function getEnv() {
  loadEnvOnce();
  const authBaseUrl =
    process.env.NEON_AUTH_BASE_URL ||
    process.env.VITE_NEON_AUTH_URL ||
    "";
  const jwksUrl =
    process.env.NEON_AUTH_JWKS_URL ||
    (authBaseUrl ? `${authBaseUrl.replace(/\/$/, "")}/.well-known/jwks.json` : "");

  return {
    databaseUrl: process.env.DATABASE_URL || "",
    authBaseUrl: authBaseUrl.replace(/\/$/, ""),
    jwksUrl,
    s3Endpoint: process.env.AWS_ENDPOINT_URL_S3 || "",
    s3AccessKeyId: process.env.AWS_ACCESS_KEY_ID || "",
    s3SecretAccessKey: process.env.AWS_SECRET_ACCESS_KEY || "",
    s3Region: process.env.AWS_REGION || "ap-southeast-1",
    s3Bucket: process.env.NEON_STORAGE_BUCKET || "deck-uploads",
    nvidiaApiKey: process.env.NVIDIA_API_KEY || "",
    nvidiaBaseUrl: (process.env.NVIDIA_NIM_BASE_URL || "https://integrate.api.nvidia.com/v1").replace(/\/$/, ""),
    nvidiaDefaultModel: process.env.NVIDIA_NIM_MODEL || "z-ai/glm-5.3-flash",
    isProd: process.env.NODE_ENV === "production" || process.env.VERCEL === "1",
  };
}
