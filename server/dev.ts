import { serve } from "@hono/node-server";
import app from "./app.js";
import { getEnv } from "./env.js";

const env = getEnv();
const port = Number(process.env.API_PORT || 3001);

console.log(`LarahCacheDeck API server listening on http://localhost:${port}`);
console.log(
  `Services configured -> Postgres: ${Boolean(env.databaseUrl)}, Auth: ${Boolean(env.authBaseUrl)}, Storage: ${Boolean(env.s3Endpoint)}, NIM AI: ${Boolean(env.nvidiaApiKey)}`
);

serve({
  fetch: app.fetch,
  port,
});
