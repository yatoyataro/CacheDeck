import { getDb } from "./db.js";

// In-memory sliding-window rate limiter keyed on authenticated user id.
// Per-serverless-instance state (same tradeoff as the upload limiter in app.ts),
// but keyed on the *user* rather than a spoofable IP header, so it holds even
// when headers are faked. An attacker would need many paid accounts to scale it.
const buckets = new Map<string, { count: number; resetAt: number }>();

function prune(now: number) {
  if (buckets.size > 1000) {
    for (const [k, v] of buckets.entries()) {
      if (now > v.resetAt) buckets.delete(k);
    }
  }
}

/**
 * Returns null if the user is allowed, or a retry-after message if they've
 * created too many decks in the current window.
 */
export async function checkDeckCreationLimit(userId: string): Promise<string | null> {
  const WINDOW_MS = 5 * 60 * 1000;
  const MAX_DECKS_PER_WINDOW = 20;

  const now = Date.now();
  prune(now);

  const entry = buckets.get(userId);
  if (!entry || now > entry.resetAt) {
    buckets.set(userId, { count: 1, resetAt: now + WINDOW_MS });
    return null;
  }

  entry.count += 1;
  if (entry.count > MAX_DECKS_PER_WINDOW) {
    const waitMinutes = Math.max(1, Math.ceil((entry.resetAt - now) / 60_000));
    return `You've created 20 decks in the last 5 minutes. Please wait about ${waitMinutes} more minute${waitMinutes === 1 ? "" : "s"} before creating another deck.`;
  }
  return null;
}

/** Absolute per-user deck cap to bound database growth. */
export async function checkDeckTotalCap(userId: string): Promise<string | null> {
  const MAX_TOTAL_DECKS = 500;
  const db = getDb();
  const [row] = (await db`
    SELECT COUNT(*)::int AS count FROM decks WHERE user_id = ${userId}
  `) as Array<{ count: number }>;
  if ((row?.count ?? 0) >= MAX_TOTAL_DECKS) {
    return `You've reached the maximum of ${MAX_TOTAL_DECKS} decks. Delete some decks to create more.`;
  }
  return null;
}
