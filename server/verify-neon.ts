import crypto from "node:crypto";
import { getDb } from "./db.js";
import { getEnv } from "./env.js";
import {
  deleteFromStorage,
  downloadBufferFromStorage,
  uploadBufferToStorage,
} from "./storage.js";

async function verifyAll() {
  const env = getEnv();
  console.log("=== 1. Verifying Neon Postgres ===");
  const db = getDb();
  const ping = await db`SELECT 1 AS ok`;
  if (!ping.length) throw new Error("Postgres ping failed");

  const testUserId = `verify-${crypto.randomUUID()}`;
  const [deck] = (await db`
    INSERT INTO decks (user_id, name, description)
    VALUES (${testUserId}, 'Verification Deck', 'E2E test')
    RETURNING id
  `) as Array<{ id: string }>;

  await db`
    INSERT INTO cards (deck_id, question, answer)
    VALUES (${deck.id}::uuid, 'Test Q', 'Test A')
  `;

  const [checked] = (await db`
    SELECT card_count FROM decks WHERE id = ${deck.id}::uuid
  `) as Array<{ card_count: number }>;
  if (checked.card_count !== 1) {
    throw new Error(`Expected card_count=1, got ${checked.card_count}`);
  }

  await db`DELETE FROM decks WHERE id = ${deck.id}::uuid`;
  console.log("PASS: Neon Postgres CRUD + card_count trigger verified & cleaned up.");

  console.log("=== 2. Verifying Neon Auth JWKS ===");
  const jwksRes = await fetch(env.jwksUrl);
  if (!jwksRes.ok) {
    throw new Error(`JWKS fetch failed with status ${jwksRes.status}`);
  }
  const jwksJson = (await jwksRes.json()) as { keys?: unknown[] };
  if (!Array.isArray(jwksJson.keys) || jwksJson.keys.length === 0) {
    throw new Error("JWKS returned empty keys array");
  }
  console.log(`PASS: Neon Auth JWKS reachable (${jwksJson.keys.length} key(s)).`);

  console.log("=== 3. Verifying Neon Object Storage (S3) ===");
  const testKey = `verify/${crypto.randomUUID()}.txt`;
  const payload = Buffer.from("LarahCacheDeck Neon Object Storage E2E check", "utf8");
  await uploadBufferToStorage(testKey, payload, "text/plain");
  const downloaded = await downloadBufferFromStorage(testKey);
  if (!downloaded.equals(payload)) {
    throw new Error("Downloaded bytes did not match uploaded payload");
  }
  await deleteFromStorage(testKey);
  console.log("PASS: Neon Object Storage upload/download/delete verified & cleaned up.");
}

verifyAll().catch((err) => {
  console.error("Neon E2E verification failed:", err);
  process.exit(1);
});
