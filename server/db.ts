import { neon } from "@neondatabase/serverless";
import { getEnv } from "./env.js";

export type DbSql = (
  strings: TemplateStringsArray,
  ...values: unknown[]
) => Promise<Record<string, any>[]>;

let cachedSql: DbSql | null = null;

export function getDb(): DbSql {
  if (cachedSql) return cachedSql;
  const { databaseUrl } = getEnv();
  if (!databaseUrl) {
    throw new Error("DATABASE_URL is not configured");
  }
  cachedSql = neon(databaseUrl) as unknown as DbSql;
  return cachedSql;
}

export const sql: DbSql = (strings, ...values) => getDb()(strings, ...values);

export async function isDeckOwner(userId: string, deckId: string): Promise<boolean> {
  const db = getDb();
  const rows = await db`
    SELECT id FROM decks
    WHERE id = ${deckId}::uuid AND user_id = ${userId}
    LIMIT 1
  `;
  return rows.length > 0;
}

export async function canAccessDeck(userId: string, deckId: string): Promise<{ allowed: boolean; isOwner: boolean }> {
  const db = getDb();
  const rows = await db`
    SELECT d.user_id,
      EXISTS (
        SELECT 1
        FROM shared_deck_access sda
        JOIN deck_shares ds ON ds.id = sda.share_id
        WHERE sda.deck_id = d.id
          AND sda.user_id = ${userId}
          AND ds.is_public = TRUE
          AND (ds.expires_at IS NULL OR ds.expires_at > NOW())
      ) AS is_shared
    FROM decks d
    WHERE d.id = ${deckId}::uuid
    LIMIT 1
  `;
  if (rows.length === 0) {
    return { allowed: false, isOwner: false };
  }
  const row = rows[0] as { user_id: string; is_shared: boolean };
  const isOwner = row.user_id === userId;
  return { allowed: isOwner || Boolean(row.is_shared), isOwner };
}
