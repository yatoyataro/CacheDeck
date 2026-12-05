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

export interface BatchCardRowInput {
  question?: string;
  answer?: string;
  explanation?: string | null;
  card_type?: string;
  options?: string[] | null;
  correct_option_index?: number | null;
  tags?: string[] | null;
  difficulty?: number;
}

export async function insertCardsBatch(
  db: DbSql,
  deckId: string,
  uploadId: string | null,
  cards: BatchCardRowInput[]
) {
  if (cards.length === 0) return [];
  const rows = cards.map((card, i) => ({
    question: card.question || "",
    answer: card.answer || "",
    explanation: card.explanation || "",
    card_type: card.card_type || "flashcard",
    options: card.options ?? null,
    correct_option_index: card.correct_option_index ?? null,
    tags: card.tags ?? [],
    position: i,
    difficulty: typeof card.difficulty === "number" ? card.difficulty : 3,
  }));

  return await db`
    INSERT INTO cards (
      deck_id, upload_id, question, answer, explanation, card_type,
      options, correct_option_index, tags, position, difficulty
    )
    SELECT
      ${deckId}::uuid,
      ${uploadId}::uuid,
      r.question,
      r.answer,
      NULLIF(r.explanation, ''),
      r.card_type,
      r.options,
      r.correct_option_index,
      COALESCE(ARRAY(SELECT jsonb_array_elements_text(COALESCE(r.tags, '[]'::jsonb))), '{}'::text[]),
      r.position,
      r.difficulty
    FROM jsonb_to_recordset(${JSON.stringify(rows)}::jsonb) AS r(
      question TEXT,
      answer TEXT,
      explanation TEXT,
      card_type VARCHAR(50),
      options JSONB,
      correct_option_index INTEGER,
      tags JSONB,
      position INTEGER,
      difficulty INTEGER
    )
    RETURNING *
  `;
}
