import { Hono } from "hono";
import { z } from "zod";
import { requireAuth, type AuthUser } from "../auth.js";
import { canAccessDeck, getDb } from "../db.js";
import { calculateSm2 } from "../sm2.js";

export const statsRoutes = new Hono();

const uuidParam = z.string().uuid("Invalid ID");

const startSessionSchema = z.object({
  deckId: z.string().uuid(),
  mode: z.enum(["flip", "flashcard", "multiple_choice", "flagged_only", "due_only", "mixed"]).optional().default("flip"),
});

const recordStatSchema = z.object({
  correct: z.boolean(),
  quality: z.number().int().min(0).max(5).optional(),
  sessionId: z.string().uuid().optional(),
  responseTime: z.number().min(0).max(3600).optional(),
  interactionType: z.enum(["flip", "multiple_choice"]).optional().default("flip"),
  selectedOptionIndex: z.number().int().min(0).max(10).optional(),
});

const toggleFlagSchema = z.object({
  flagged: z.boolean(),
});

statsRoutes.get("/stats/user", requireAuth, async (c) => {
  const user = c.get("user") as AuthUser;
  const db = getDb();

  const [deckTotalsRows, cardAggRows, sessionAggRows, flaggedList, recentSessions] =
    await Promise.all([
      db`
        SELECT
          COUNT(*)::int AS total_decks,
          COALESCE(SUM(card_count), 0)::int AS total_cards
        FROM decks
        WHERE user_id = ${user.id}
      `,
      db`
        SELECT
          COUNT(*) FILTER (WHERE attempts > 0)::int AS cards_studied,
          COUNT(*) FILTER (WHERE flagged = TRUE)::int AS flagged_cards,
          COUNT(*) FILTER (WHERE next_review_at IS NOT NULL AND next_review_at <= NOW())::int AS due_cards,
          COALESCE(SUM(attempts), 0)::int AS total_attempts,
          COALESCE(SUM(correct), 0)::int AS total_correct,
          COALESCE(MAX(best_streak), 0)::int AS best_streak,
          COALESCE(AVG(current_streak) FILTER (WHERE attempts > 0), 0)::float AS avg_streak,
          MAX(last_reviewed_at) AS last_activity
        FROM user_card_stats
        WHERE user_id = ${user.id}
      `,
      db`
        SELECT
          COUNT(*)::int AS total_sessions,
          COALESCE(SUM(duration_seconds), 0)::int AS total_seconds,
          COUNT(DISTINCT DATE(started_at)) FILTER (WHERE started_at >= NOW() - INTERVAL '30 days')::int AS days_active
        FROM study_sessions
        WHERE user_id = ${user.id}
      `,
      db`
        SELECT
          ucs.card_id,
          c.deck_id,
          d.name AS deck_name,
          c.question,
          ucs.attempts,
          ucs.correct,
          CASE WHEN ucs.attempts > 0 THEN ROUND((ucs.correct::numeric / ucs.attempts) * 100, 1)::float ELSE 0 END AS accuracy,
          ucs.last_reviewed_at AS last_reviewed
        FROM user_card_stats ucs
        JOIN cards c ON c.id = ucs.card_id
        JOIN decks d ON d.id = c.deck_id
        WHERE ucs.user_id = ${user.id} AND ucs.flagged = TRUE
        ORDER BY ucs.flagged_at DESC NULLS LAST
        LIMIT 15
      `,
      db`
        SELECT
          ss.id AS session_id,
          ss.deck_id,
          d.name AS deck_name,
          ss.mode,
          ss.started_at,
          ss.completed_at,
          ss.cards_studied,
          ss.cards_correct,
          CASE WHEN ss.cards_studied > 0 THEN ROUND((ss.cards_correct::numeric / ss.cards_studied) * 100, 1)::float ELSE 0 END AS accuracy,
          CASE WHEN ss.duration_seconds IS NOT NULL THEN ROUND(ss.duration_seconds / 60.0, 1)::float ELSE 0 END AS duration_minutes
        FROM study_sessions ss
        JOIN decks d ON d.id = ss.deck_id
        WHERE ss.user_id = ${user.id}
        ORDER BY ss.started_at DESC
        LIMIT 10
      `,
    ]);

  const deckTotals = deckTotalsRows[0] as { total_decks: number; total_cards: number } | undefined;
  const cardAgg = cardAggRows[0] as any;
  const sessionAgg = sessionAggRows[0] as any;

  const totalCards = deckTotals?.total_cards || 0;
  const cardsStudied = cardAgg?.cards_studied || 0;
  const totalAttempts = cardAgg?.total_attempts || 0;
  const totalCorrect = cardAgg?.total_correct || 0;

  return c.json({
    overview: {
      total_decks: deckTotals?.total_decks || 0,
      total_cards: totalCards,
      cards_studied: cardsStudied,
      cards_unstudied: Math.max(0, totalCards - cardsStudied),
      study_progress_percentage: totalCards > 0 ? Number(((cardsStudied / totalCards) * 100).toFixed(1)) : 0,
      flagged_cards: cardAgg?.flagged_cards || 0,
      due_cards: cardAgg?.due_cards || 0,
      total_sessions: sessionAgg?.total_sessions || 0,
      total_study_hours: Number(((sessionAgg?.total_seconds || 0) / 3600).toFixed(2)),
      last_activity: cardAgg?.last_activity || null,
      days_active_last_30: sessionAgg?.days_active || 0,
    },
    performance: {
      total_attempts: totalAttempts,
      total_correct: totalCorrect,
      overall_accuracy: totalAttempts > 0 ? Number(((totalCorrect / totalAttempts) * 100).toFixed(1)) : 0,
      best_streak: cardAgg?.best_streak || 0,
      average_current_streak: Number((cardAgg?.avg_streak || 0).toFixed(1)),
    },
    flagged_cards: flaggedList,
    recent_sessions: recentSessions,
  });
});

statsRoutes.get("/stats/deck/:deckId", requireAuth, async (c) => {
  const user = c.get("user") as AuthUser;
  const deckIdCheck = uuidParam.safeParse(c.req.param("deckId"));
  if (!deckIdCheck.success) return c.json({ error: "Invalid deck ID" }, 400);
  const deckId = deckIdCheck.data;

  const db = getDb();
  const deckRows = (await db`
    SELECT d.id, d.name, d.card_count, d.user_id,
      EXISTS (
        SELECT 1
        FROM shared_deck_access sda
        JOIN deck_shares ds ON ds.id = sda.share_id
        WHERE sda.deck_id = d.id
          AND sda.user_id = ${user.id}
          AND ds.is_public = TRUE
          AND (ds.expires_at IS NULL OR ds.expires_at > NOW())
      ) AS is_shared
    FROM decks d
    WHERE d.id = ${deckId}::uuid
    LIMIT 1
  `) as Array<any>;

  if (deckRows.length === 0 || (deckRows[0].user_id !== user.id && !deckRows[0].is_shared)) {
    return c.json({ error: "Deck not found" }, 404);
  }
  const deck = deckRows[0];

  const [aggRows, sessAggRows, flaggedCards, recentSessions] = await Promise.all([
    db`
      SELECT
        COUNT(DISTINCT c.id)::int AS total_cards,
        COUNT(DISTINCT CASE WHEN ucs.attempts > 0 THEN c.id END)::int AS cards_studied,
        COUNT(DISTINCT CASE WHEN ucs.flagged = TRUE THEN c.id END)::int AS flagged_count,
        COUNT(DISTINCT CASE WHEN ucs.next_review_at IS NOT NULL AND ucs.next_review_at <= NOW() THEN c.id END)::int AS due_count,
        COALESCE(SUM(ucs.attempts), 0)::int AS total_attempts,
        COALESCE(SUM(ucs.correct), 0)::int AS total_correct,
        MAX(ucs.last_reviewed_at) AS last_studied_at
      FROM cards c
      LEFT JOIN user_card_stats ucs ON ucs.card_id = c.id AND ucs.user_id = ${user.id}
      WHERE c.deck_id = ${deckId}::uuid
    `,
    db`
      SELECT COUNT(*)::int AS session_count
      FROM study_sessions
      WHERE deck_id = ${deckId}::uuid AND user_id = ${user.id}
    `,
    db`
      SELECT
        c.id AS card_id,
        c.question,
        ucs.attempts,
        ucs.correct,
        CASE WHEN ucs.attempts > 0 THEN ROUND((ucs.correct::numeric / ucs.attempts) * 100, 1)::float ELSE 0 END AS accuracy,
        ucs.last_reviewed_at AS last_reviewed
      FROM user_card_stats ucs
      JOIN cards c ON c.id = ucs.card_id
      WHERE c.deck_id = ${deckId}::uuid AND ucs.user_id = ${user.id} AND ucs.flagged = TRUE
      ORDER BY ucs.flagged_at DESC NULLS LAST
    `,
    db`
      SELECT
        id, mode, started_at, completed_at, cards_studied, cards_correct,
        CASE WHEN cards_studied > 0 THEN ROUND((cards_correct::numeric / cards_studied) * 100, 1)::float ELSE 0 END AS accuracy,
        CASE WHEN duration_seconds IS NOT NULL THEN ROUND(duration_seconds / 60.0, 1)::float ELSE 0 END AS duration_minutes
      FROM study_sessions
      WHERE deck_id = ${deckId}::uuid AND user_id = ${user.id}
      ORDER BY started_at DESC
      LIMIT 10
    `,
  ]);

  const agg = aggRows[0] as any;
  const sessAgg = sessAggRows[0] as { session_count: number } | undefined;

  const totalCards = agg?.total_cards || deck.card_count || 0;
  const cardsStudied = agg?.cards_studied || 0;
  const totalAttempts = agg?.total_attempts || 0;
  const totalCorrect = agg?.total_correct || 0;

  return c.json({
    deck: { id: deck.id, name: deck.name, card_count: totalCards },
    statistics: {
      total_cards: totalCards,
      cards_studied: cardsStudied,
      cards_unstudied: Math.max(0, totalCards - cardsStudied),
      flagged_count: agg?.flagged_count || 0,
      due_count: agg?.due_count || 0,
      total_attempts: totalAttempts,
      total_correct: totalCorrect,
      accuracy_percentage: totalAttempts > 0 ? Number(((totalCorrect / totalAttempts) * 100).toFixed(1)) : 0,
      session_count: sessAgg?.session_count || 0,
      last_studied_at: agg?.last_studied_at || null,
      completion_percentage: totalCards > 0 ? Number(((cardsStudied / totalCards) * 100).toFixed(1)) : 0,
    },
    flagged_cards: flaggedCards,
    recent_sessions: recentSessions,
  });
});

statsRoutes.post("/sessions/start", requireAuth, async (c) => {
  const user = c.get("user") as AuthUser;
  const body = await c.req.json();
  const parsed = startSessionSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "Invalid session payload" }, 400);
  }

  const { deckId, mode } = parsed.data;
  const db = getDb();
  const deckRows = (await db`
    SELECT d.name, d.user_id,
      EXISTS (
        SELECT 1
        FROM shared_deck_access sda
        JOIN deck_shares ds ON ds.id = sda.share_id
        WHERE sda.deck_id = d.id
          AND sda.user_id = ${user.id}
          AND ds.is_public = TRUE
          AND (ds.expires_at IS NULL OR ds.expires_at > NOW())
      ) AS is_shared
    FROM decks d
    WHERE d.id = ${deckId}::uuid
    LIMIT 1
  `) as Array<{ name: string; user_id: string; is_shared: boolean }>;

  if (deckRows.length === 0) {
    return c.json({ error: "Deck not found" }, 404);
  }
  const deck = deckRows[0];
  const isOwner = deck.user_id === user.id;
  if (!isOwner && !deck.is_shared) {
    return c.json({ error: "Deck not found" }, 404);
  }

  const [sessionRows] = await Promise.all([
    db`
      INSERT INTO study_sessions (user_id, deck_id, mode)
      VALUES (${user.id}, ${deckId}::uuid, ${mode})
      RETURNING id AS session_id, deck_id, mode, started_at
    `,
    isOwner
      ? db`UPDATE decks SET last_studied_at = NOW() WHERE id = ${deckId}::uuid AND user_id = ${user.id}`
      : db`UPDATE shared_deck_access SET last_studied_at = NOW() WHERE deck_id = ${deckId}::uuid AND user_id = ${user.id}`,
  ]);

  return c.json({
    ...sessionRows[0],
    deck_name: deck.name,
  }, 201);
});

statsRoutes.post("/sessions/:sessionId/complete", requireAuth, async (c) => {
  const user = c.get("user") as AuthUser;
  const sessionIdCheck = uuidParam.safeParse(c.req.param("sessionId"));
  if (!sessionIdCheck.success) return c.json({ error: "Invalid session ID" }, 400);
  const sessionId = sessionIdCheck.data;

  const body = await c.req.json().catch(() => ({}));
  const cardsStudied = typeof body.cardsStudied === "number" ? Math.max(0, Math.round(body.cardsStudied)) : undefined;
  const cardsCorrect = typeof body.cardsCorrect === "number" ? Math.max(0, Math.round(body.cardsCorrect)) : undefined;

  const db = getDb();
  const rows = (await db`
    UPDATE study_sessions
    SET
      completed = TRUE,
      completed_at = NOW(),
      duration_seconds = GREATEST(1, EXTRACT(EPOCH FROM (NOW() - started_at))::int),
      cards_studied = COALESCE(${cardsStudied ?? null}, cards_studied),
      cards_correct = COALESCE(${cardsCorrect ?? null}, cards_correct)
    WHERE id = ${sessionId}::uuid AND user_id = ${user.id}
    RETURNING *
  `) as Array<any>;

  if (rows.length === 0) {
    return c.json({ error: "Session not found" }, 404);
  }
  const s = rows[0];
  return c.json({
    session_id: s.id,
    completed: s.completed,
    completed_at: s.completed_at,
    duration_seconds: s.duration_seconds,
    duration_minutes: Number(((s.duration_seconds || 0) / 60).toFixed(1)),
    cards_studied: s.cards_studied,
    cards_correct: s.cards_correct,
    accuracy: s.cards_studied > 0 ? Number(((s.cards_correct / s.cards_studied) * 100).toFixed(1)) : 0,
  });
});

statsRoutes.post("/cards/:cardId/stats", requireAuth, async (c) => {
  const user = c.get("user") as AuthUser;
  const cardIdCheck = uuidParam.safeParse(c.req.param("cardId"));
  if (!cardIdCheck.success) return c.json({ error: "Invalid card ID" }, 400);
  const cardId = cardIdCheck.data;

  const body = await c.req.json();
  const parsed = recordStatSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "Invalid stats payload" }, 400);
  }

  const db = getDb();
  // Single-RTT read: verify card + deck access + existing stats + optional session ownership
  const cardRows = (await db`
    SELECT
      c.deck_id,
      d.user_id AS owner_id,
      EXISTS (
        SELECT 1
        FROM shared_deck_access sda
        JOIN deck_shares ds ON ds.id = sda.share_id
        WHERE sda.deck_id = d.id
          AND sda.user_id = ${user.id}
          AND ds.is_public = TRUE
          AND (ds.expires_at IS NULL OR ds.expires_at > NOW())
      ) AS is_shared,
      ucs.attempts,
      ucs.correct,
      ucs.flagged,
      ucs.current_streak,
      ucs.best_streak,
      ucs.ease_factor::float AS ease_factor,
      ucs.interval_days,
      ucs.repetitions,
      CASE
        WHEN ${parsed.data.sessionId ?? null}::uuid IS NOT NULL
        THEN EXISTS (
          SELECT 1 FROM study_sessions ss
          WHERE ss.id = ${parsed.data.sessionId ?? null}::uuid AND ss.user_id = ${user.id}
        )
        ELSE FALSE
      END AS valid_session
    FROM cards c
    JOIN decks d ON d.id = c.deck_id
    LEFT JOIN user_card_stats ucs ON ucs.card_id = c.id AND ucs.user_id = ${user.id}
    WHERE c.id = ${cardId}::uuid
    LIMIT 1
  `) as Array<any>;

  if (cardRows.length === 0) {
    return c.json({ error: "Card not found" }, 404);
  }
  const prev = cardRows[0];
  if (prev.owner_id !== user.id && !prev.is_shared) {
    return c.json({ error: "Card not found" }, 404);
  }

  const qualityInput = parsed.data.quality !== undefined ? parsed.data.quality : parsed.data.correct;
  const sm2 = calculateSm2(
    {
      easeFactor: prev.ease_factor,
      intervalDays: prev.interval_days,
      repetitions: prev.repetitions,
      currentStreak: prev.current_streak,
      bestStreak: prev.best_streak,
    },
    qualityInput
  );

  const newAttempts = (prev.attempts || 0) + 1;
  const newCorrect = (prev.correct || 0) + (sm2.correct ? 1 : 0);
  const accuracy = newAttempts > 0 ? (newCorrect / newAttempts) * 100 : 0;
  const autoFlagged = !prev.flagged && newAttempts >= 3 && accuracy < 50;
  const flagged = Boolean(prev.flagged || autoFlagged);
  const validSessionId = prev.valid_session ? parsed.data.sessionId ?? null : null;

  const [updatedRows] = await Promise.all([
    db`
      INSERT INTO user_card_stats (
        user_id, card_id, attempts, correct, flagged, flagged_at,
        current_streak, best_streak, ease_factor, interval_days,
        repetitions, next_review_at, last_reviewed_at
      )
      VALUES (
        ${user.id},
        ${cardId}::uuid,
        ${newAttempts},
        ${newCorrect},
        ${flagged},
        ${autoFlagged ? new Date().toISOString() : null},
        ${sm2.currentStreak},
        ${sm2.bestStreak},
        ${sm2.easeFactor},
        ${sm2.intervalDays},
        ${sm2.repetitions},
        ${sm2.nextReviewAt},
        NOW()
      )
      ON CONFLICT (user_id, card_id) DO UPDATE SET
        attempts = EXCLUDED.attempts,
        correct = EXCLUDED.correct,
        flagged = CASE WHEN ${autoFlagged} THEN TRUE ELSE user_card_stats.flagged END,
        flagged_at = CASE WHEN ${autoFlagged} THEN NOW() ELSE user_card_stats.flagged_at END,
        current_streak = EXCLUDED.current_streak,
        best_streak = EXCLUDED.best_streak,
        ease_factor = EXCLUDED.ease_factor,
        interval_days = EXCLUDED.interval_days,
        repetitions = EXCLUDED.repetitions,
        next_review_at = EXCLUDED.next_review_at,
        last_reviewed_at = NOW(),
        updated_at = NOW()
      RETURNING *
    `,
    validSessionId
      ? db`
          UPDATE study_sessions
          SET
            cards_studied = cards_studied + 1,
            cards_correct = cards_correct + ${sm2.correct ? 1 : 0}
          WHERE id = ${validSessionId}::uuid AND user_id = ${user.id}
        `
      : Promise.resolve([]),
    db`
      INSERT INTO card_interactions (
        session_id, user_id, card_id, interaction_type, correct,
        quality, response_time_seconds, selected_option_index
      )
      VALUES (
        ${validSessionId}::uuid,
        ${user.id},
        ${cardId}::uuid,
        ${parsed.data.interactionType},
        ${sm2.correct},
        ${sm2.quality},
        ${parsed.data.responseTime ?? null},
        ${parsed.data.selectedOptionIndex ?? null}
      )
    `,
  ]);

  const updated = updatedRows[0] as any;

  return c.json({
    stats: {
      card_id: cardId,
      attempts: updated.attempts,
      correct: updated.correct,
      accuracy: Number(accuracy.toFixed(1)),
      flagged: updated.flagged,
      auto_flagged: autoFlagged,
      last_reviewed_at: updated.last_reviewed_at,
      current_streak: updated.current_streak,
      best_streak: updated.best_streak,
      ease_factor: Number(updated.ease_factor),
      interval_days: updated.interval_days,
      next_review_at: updated.next_review_at,
    },
  });
});

statsRoutes.post("/cards/:cardId/flag", requireAuth, async (c) => {
  const user = c.get("user") as AuthUser;
  const cardIdCheck = uuidParam.safeParse(c.req.param("cardId"));
  if (!cardIdCheck.success) return c.json({ error: "Invalid card ID" }, 400);
  const cardId = cardIdCheck.data;

  const body = await c.req.json();
  const parsed = toggleFlagSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "Invalid flag payload" }, 400);
  }

  const db = getDb();
  const cardCheck = (await db`SELECT deck_id FROM cards WHERE id = ${cardId}::uuid LIMIT 1`) as Array<{ deck_id: string }>;
  if (cardCheck.length === 0) {
    return c.json({ error: "Card not found" }, 404);
  }
  const access = await canAccessDeck(user.id, cardCheck[0].deck_id);
  if (!access.allowed) {
    return c.json({ error: "Card not found" }, 404);
  }

  await db`
    INSERT INTO user_card_stats (user_id, card_id, flagged, flagged_at)
    VALUES (${user.id}, ${cardId}::uuid, ${parsed.data.flagged}, ${parsed.data.flagged ? new Date().toISOString() : null})
    ON CONFLICT (user_id, card_id) DO UPDATE SET
      flagged = EXCLUDED.flagged,
      flagged_at = CASE WHEN EXCLUDED.flagged THEN NOW() ELSE NULL END,
      updated_at = NOW()
  `;

  return c.json({ card_id: cardId, flagged: parsed.data.flagged });
});
