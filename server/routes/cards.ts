import { Hono } from "hono";
import { z } from "zod";
import { requireAuth, type AuthUser } from "../auth.js";
import { canAccessDeck, getDb, isDeckOwner } from "../db.js";

export const cardRoutes = new Hono();

const uuidParam = z.string().uuid("Invalid ID");

export const createCardSchema = z.object({
  question: z.string().trim().min(1, "Question is required").max(5000, "Question must be 5000 characters or fewer"),
  answer: z.string().trim().min(1, "Answer is required").max(5000, "Answer must be 5000 characters or fewer"),
  explanation: z.string().trim().max(2000).nullable().optional(),
  card_type: z.enum(["flashcard", "multiple_choice", "true_false"]).optional().default("flashcard"),
  options: z.array(z.string().max(500)).max(12).nullable().optional(),
  correct_option_index: z.number().int().min(0).max(10).nullable().optional(),
  tags: z
    .array(z.string().trim().max(40))
    .max(20)
    .nullable()
    .optional()
    .transform((v) => v ?? []),
  position: z.number().int().min(0).optional(),
  difficulty: z.number().int().min(0).max(5).optional().default(3),
});

export const updateCardSchema = z.object({
  question: z.string().trim().min(1, "Question is required").max(5000, "Question must be 5000 characters or fewer").optional(),
  answer: z.string().trim().min(1, "Answer is required").max(5000, "Answer must be 5000 characters or fewer").optional(),
  explanation: z.string().trim().max(2000).nullable().optional(),
  card_type: z.enum(["flashcard", "multiple_choice", "true_false"]).optional(),
  options: z.array(z.string().max(500)).max(12).nullable().optional(),
  correct_option_index: z.number().int().min(0).max(10).nullable().optional(),
  tags: z.array(z.string().trim().max(40)).max(20).nullable().optional(),
  position: z.number().int().min(0).optional(),
  difficulty: z.number().int().min(0).max(5).optional(),
});

function formatZodIssue(issue?: z.ZodIssue, fallback = "Invalid payload"): string {
  if (!issue) return fallback;
  return issue.path.length > 0 ? `${issue.path.join(".")}: ${issue.message}` : issue.message;
}

const reorderSchema = z.object({
  cardOrders: z
    .array(
      z.object({
        cardId: z.string().uuid(),
        position: z.number().int().min(0),
      })
    )
    .max(2000),
});

// Absolute per-deck card cap to bound database growth
const MAX_CARDS_PER_DECK = 1000;

cardRoutes.get("/decks/:deckId/cards", requireAuth, async (c) => {
  const user = c.get("user") as AuthUser;
  const deckIdCheck = uuidParam.safeParse(c.req.param("deckId"));
  if (!deckIdCheck.success) return c.json({ error: "Invalid deck ID" }, 400);
  const deckId = deckIdCheck.data;

  const access = await canAccessDeck(user.id, deckId);
  if (!access.allowed) {
    return c.json({ error: "Deck not found" }, 404);
  }

  const db = getDb();
  const cards = await db`
    SELECT
      c.*,
      COALESCE(ucs.attempts, 0)::int AS user_attempts,
      COALESCE(ucs.correct, 0)::int AS user_correct,
      COALESCE(ucs.flagged, FALSE) AS user_flagged,
      ucs.next_review_at,
      ucs.interval_days,
      ucs.ease_factor::float AS ease_factor
    FROM cards c
    LEFT JOIN user_card_stats ucs
      ON ucs.card_id = c.id AND ucs.user_id = ${user.id}
    WHERE c.deck_id = ${deckId}::uuid
    ORDER BY c.position ASC, c.created_at ASC
  `;

  return c.json({ cards });
});

cardRoutes.post("/decks/:deckId/cards", requireAuth, async (c) => {
  const user = c.get("user") as AuthUser;
  const deckIdCheck = uuidParam.safeParse(c.req.param("deckId"));
  if (!deckIdCheck.success) return c.json({ error: "Invalid deck ID" }, 400);
  const deckId = deckIdCheck.data;

  if (!(await isDeckOwner(user.id, deckId))) {
    return c.json({ error: "Deck not found or access denied" }, 404);
  }

  const body = await c.req.json();
  const parsed = createCardSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: formatZodIssue(parsed.error.issues[0], "Invalid card payload") }, 400);
  }

  const db = getDb();
  const data = parsed.data;
  const [posRow] = (await db`
    SELECT COALESCE(MAX(position), -1) + 1 AS next_pos, COUNT(*)::int AS card_count
    FROM cards WHERE deck_id = ${deckId}::uuid
  `) as Array<{ next_pos: number; card_count: number }>;

  if (posRow.card_count >= MAX_CARDS_PER_DECK) {
    return c.json(
      { error: `This deck has reached the maximum of ${MAX_CARDS_PER_DECK} cards.`, code: "CARD_LIMIT_EXCEEDED", retryable: false },
      400
    );
  }

  const [card] = await db`
    INSERT INTO cards (
      deck_id, question, answer, explanation, card_type,
      options, correct_option_index, tags, position, difficulty
    )
    VALUES (
      ${deckId}::uuid,
      ${data.question},
      ${data.answer},
      ${data.explanation || null},
      ${data.card_type},
      ${data.options ? JSON.stringify(data.options) : null}::jsonb,
      ${data.correct_option_index ?? null},
      ${data.tags},
      ${data.position ?? posRow.next_pos},
      ${data.difficulty}
    )
    RETURNING *
  `;

  return c.json({ card }, 201);
});

cardRoutes.patch("/cards/:cardId", requireAuth, async (c) => {
  const user = c.get("user") as AuthUser;
  const cardIdCheck = uuidParam.safeParse(c.req.param("cardId"));
  if (!cardIdCheck.success) return c.json({ error: "Invalid card ID" }, 400);
  const cardId = cardIdCheck.data;

  const body = await c.req.json();
  const parsed = updateCardSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: formatZodIssue(parsed.error.issues[0], "Invalid card update") }, 400);
  }

  const db = getDb();
  const data = parsed.data;

  const rows = await db`
    UPDATE cards c
    SET
      question = COALESCE(${data.question ?? null}, c.question),
      answer = COALESCE(${data.answer ?? null}, c.answer),
      explanation = CASE WHEN ${data.explanation !== undefined} THEN ${data.explanation ?? null} ELSE c.explanation END,
      card_type = COALESCE(${data.card_type ?? null}, c.card_type),
      options = CASE WHEN ${data.options !== undefined} THEN ${data.options ? JSON.stringify(data.options) : null}::jsonb ELSE c.options END,
      correct_option_index = CASE WHEN ${data.correct_option_index !== undefined} THEN ${data.correct_option_index ?? null} ELSE c.correct_option_index END,
      tags = COALESCE(${data.tags ?? null}, c.tags),
      position = COALESCE(${data.position ?? null}, c.position),
      difficulty = COALESCE(${data.difficulty ?? null}, c.difficulty),
      updated_at = NOW()
    FROM decks d
    WHERE c.id = ${cardId}::uuid
      AND d.id = c.deck_id
      AND d.user_id = ${user.id}
    RETURNING c.*
  `;

  if (rows.length === 0) {
    return c.json({ error: "Card not found or access denied" }, 404);
  }
  return c.json({ card: rows[0] });
});

cardRoutes.delete("/cards/:cardId", requireAuth, async (c) => {
  const user = c.get("user") as AuthUser;
  const cardIdCheck = uuidParam.safeParse(c.req.param("cardId"));
  if (!cardIdCheck.success) return c.json({ error: "Invalid card ID" }, 400);
  const cardId = cardIdCheck.data;

  const db = getDb();
  const deleted = await db`
    DELETE FROM cards c
    USING decks d
    WHERE c.id = ${cardId}::uuid
      AND d.id = c.deck_id
      AND d.user_id = ${user.id}
    RETURNING c.id
  `;

  if (deleted.length === 0) {
    return c.json({ error: "Card not found or access denied" }, 404);
  }
  return c.json({ success: true });
});

cardRoutes.put("/decks/:deckId/cards/reorder", requireAuth, async (c) => {
  const user = c.get("user") as AuthUser;
  const deckIdCheck = uuidParam.safeParse(c.req.param("deckId"));
  if (!deckIdCheck.success) return c.json({ error: "Invalid deck ID" }, 400);
  const deckId = deckIdCheck.data;

  if (!(await isDeckOwner(user.id, deckId))) {
    return c.json({ error: "Deck not found or access denied" }, 404);
  }

  const body = await c.req.json();
  const parsed = reorderSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "Invalid reorder payload" }, 400);
  }

  const db = getDb();
  if (parsed.data.cardOrders.length > 0) {
    await db`
      UPDATE cards AS c
      SET position = r.position, updated_at = NOW()
      FROM jsonb_to_recordset(${JSON.stringify(parsed.data.cardOrders)}::jsonb) AS r(
        "cardId" UUID,
        position INTEGER
      )
      WHERE c.id = r."cardId" AND c.deck_id = ${deckId}::uuid
    `;
  }

  return c.json({ success: true });
});
