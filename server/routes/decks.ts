import { Hono } from "hono";
import { z } from "zod";
import { requireAuth, type AuthUser } from "../auth.js";
import { canAccessDeck, getDb, insertCardsBatch, isDeckOwner } from "../db.js";
import { deleteFromStorage } from "../storage.js";
import { checkDeckCreationLimit, checkDeckTotalCap } from "../ratelimit.js";

export const deckRoutes = new Hono();

const uuidParam = z.string().uuid("Invalid deck ID");

const cardInputSchema = z.object({
  question: z.string().trim().min(1).max(5000),
  answer: z.string().trim().min(1).max(5000),
  explanation: z
    .string()
    .trim()
    .max(2000)
    .nullable()
    .optional()
    .transform((v) => v ?? ""),
  card_type: z.enum(["flashcard", "multiple_choice", "true_false"]).optional().default("flashcard"),
  options: z.array(z.string().max(500)).max(12).nullable().optional(),
  correct_option_index: z.number().int().min(0).max(10).nullable().optional(),
  tags: z
    .array(z.string().trim().max(40))
    .max(20)
    .nullable()
    .optional()
    .transform((v) => v ?? []),
});

// Escape LIKE wildcards so user input can't craft expensive scans (behavioral, not injection)
function escapeLike(s: string): string {
  return s.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

const createDeckSchema = z.object({
  name: z.string().trim().min(1, "Deck name is required").max(255),
  description: z.string().trim().max(2000).nullable().optional(),
  tags: z
    .array(z.string().trim().max(40))
    .max(10)
    .nullable()
    .optional()
    .transform((v) => v ?? []),
  cards: z.array(cardInputSchema).max(500).optional().default([]),
});

const updateDeckSchema = z.object({
  name: z.string().trim().min(1).max(255).optional(),
  description: z.string().trim().max(2000).nullable().optional(),
  tags: z.array(z.string().trim().max(40)).max(10).nullable().optional(),
});

const importDeckSchema = z.object({
  name: z.string().trim().min(1).max(255),
  description: z.string().trim().max(2000).nullable().optional(),
  format: z.enum(["json", "csv", "tsv"]).optional().default("json"),
  content: z.string().min(1).max(2_000_000),
});

function parseDelimitedCards(content: string, delimiter: "," | "\t") {
  const lines = content
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

  const cards: Array<z.infer<typeof cardInputSchema>> = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    // Simple RFC-4180 aware split for CSV or tab-split for Anki TSV
    const parts: string[] = [];
    if (delimiter === "\t") {
      parts.push(...line.split("\t"));
    } else {
      let cur = "";
      let inQuotes = false;
      for (let c = 0; c < line.length; c++) {
        const ch = line[c];
        if (ch === '"') {
          if (inQuotes && line[c + 1] === '"') {
            cur += '"';
            c++;
          } else {
            inQuotes = !inQuotes;
          }
        } else if (ch === "," && !inQuotes) {
          parts.push(cur);
          cur = "";
        } else {
          cur += ch;
        }
      }
      parts.push(cur);
    }

    const q = (parts[0] || "").trim();
    const a = (parts[1] || "").trim();
    // Skip header row
    if (i === 0 && /^question$/i.test(q) && /^answer$/i.test(a)) continue;
    if (!q || !a) continue;

    const explanation = (parts[2] || "").trim();
    const tagsRaw = (parts[3] || "").trim();
    const tags = tagsRaw ? tagsRaw.split(/[;|]/).map((t) => t.trim()).filter(Boolean) : [];
    cards.push({
      question: q,
      answer: a,
      explanation,
      card_type: "flashcard",
      options: null,
      correct_option_index: null,
      tags,
    });
  }
  return cards;
}

deckRoutes.get("/decks", requireAuth, async (c) => {
  const user = c.get("user") as AuthUser;
  const q = (c.req.query("q") || "").trim().slice(0, 200);
  const tag = (c.req.query("tag") || "").trim().slice(0, 200);
  const db = getDb();

  const rows = await db`
    SELECT
      d.id, d.user_id, d.name, d.description, d.tags, d.card_count,
      d.last_studied_at, d.created_at, d.updated_at,
      COUNT(DISTINCT CASE WHEN ucs.attempts > 0 THEN ucs.card_id END)::int AS studied_count,
      COUNT(DISTINCT CASE WHEN ucs.attempts > 0 AND ucs.correct * 2 >= ucs.attempts THEN ucs.card_id END)::int AS mastered_count,
      COUNT(DISTINCT CASE WHEN ucs.next_review_at IS NOT NULL AND ucs.next_review_at <= NOW() THEN ucs.card_id END)::int AS due_count
    FROM decks d
    LEFT JOIN cards c ON c.deck_id = d.id
    LEFT JOIN user_card_stats ucs ON ucs.card_id = c.id AND ucs.user_id = ${user.id}
    WHERE d.user_id = ${user.id}
      AND (${q === ""} OR d.name ILIKE ${"%" + escapeLike(q) + "%"} OR COALESCE(d.description, '') ILIKE ${"%" + escapeLike(q) + "%"})
      AND (${tag === ""} OR ${tag} = ANY(COALESCE(d.tags, '{}')))
    GROUP BY d.id
    ORDER BY d.created_at DESC
  `;

  return c.json({ decks: rows });
});

deckRoutes.post("/decks", requireAuth, async (c) => {
  const user = c.get("user") as AuthUser;

  const limitError = (await checkDeckCreationLimit(user.id)) || (await checkDeckTotalCap(user.id));
  if (limitError) {
    return c.json({ error: limitError, code: "DECK_LIMIT_EXCEEDED", retryable: true }, 429);
  }

  const body = await c.req.json();
  const parsed = createDeckSchema.safeParse(body);

  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || "Invalid deck data" }, 400);
  }

  const db = getDb();
  const { name, description, tags, cards } = parsed.data;

  const [deck] = (await db`
    INSERT INTO decks (user_id, name, description, tags)
    VALUES (${user.id}, ${name}, ${description || null}, ${tags})
    RETURNING *
  `) as Array<{ id: string }>;

  if (cards.length > 0) {
    await insertCardsBatch(db, deck.id, null, cards);
  }

  const [updatedDeck] = await db`SELECT * FROM decks WHERE id = ${deck.id}::uuid`;
  return c.json({ deck: updatedDeck, cardCount: cards.length }, 201);
});

deckRoutes.post("/decks/import", requireAuth, async (c) => {
  const user = c.get("user") as AuthUser;

  const limitError = (await checkDeckCreationLimit(user.id)) || (await checkDeckTotalCap(user.id));
  if (limitError) {
    return c.json({ error: limitError, code: "DECK_LIMIT_EXCEEDED", retryable: true }, 429);
  }

  const body = await c.req.json();
  const parsed = importDeckSchema.safeParse(body);

  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || "Invalid import payload" }, 400);
  }

  const { name, description, format, content } = parsed.data;
  let cards: Array<z.infer<typeof cardInputSchema>> = [];

  try {
    if (format === "json") {
      const raw = JSON.parse(content);
      const arr = Array.isArray(raw) ? raw : Array.isArray(raw?.cards) ? raw.cards : [];
      cards = arr
        .map((item: any) => ({
          question: String(item.question || "").trim(),
          answer: String(item.answer || "").trim(),
          explanation: String(item.explanation || "").trim(),
          card_type:
            item.card_type === "multiple_choice" && Array.isArray(item.options) && item.options.length >= 2
              ? ("multiple_choice" as const)
              : ("flashcard" as const),
          options: Array.isArray(item.options) ? item.options.map(String) : null,
          correct_option_index:
            typeof item.correct_option_index === "number" ? item.correct_option_index : null,
          tags: Array.isArray(item.tags) ? item.tags.map(String) : [],
        }))
        .filter((c: any) => c.question && c.answer);
    } else {
      cards = parseDelimitedCards(content, format === "tsv" ? "\t" : ",");
    }
  } catch {
    return c.json({ error: "Could not parse imported file. Check JSON/CSV formatting." }, 400);
  }

  if (cards.length === 0) {
    return c.json({ error: "No valid flashcards found in imported content." }, 400);
  }

  const db = getDb();
  const [deck] = (await db`
    INSERT INTO decks (user_id, name, description)
    VALUES (${user.id}, ${name}, ${description || null})
    RETURNING *
  `) as Array<{ id: string }>;

  const toImport = cards.slice(0, 500);
  await insertCardsBatch(db, deck.id, null, toImport);

  const [finalDeck] = await db`SELECT * FROM decks WHERE id = ${deck.id}::uuid`;
  return c.json({ deck: finalDeck, cardsImported: toImport.length }, 201);
});

deckRoutes.get("/decks/:deckId", requireAuth, async (c) => {
  const user = c.get("user") as AuthUser;
  const deckIdCheck = uuidParam.safeParse(c.req.param("deckId"));
  if (!deckIdCheck.success) return c.json({ error: "Invalid deck ID" }, 400);
  const deckId = deckIdCheck.data;

  const db = getDb();
  const rows = (await db`
    SELECT d.*,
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

  if (rows.length === 0) {
    return c.json({ error: "Deck not found" }, 404);
  }
  const { is_shared, ...deck } = rows[0];
  const isOwner = deck.user_id === user.id;
  if (!isOwner && !is_shared) {
    return c.json({ error: "Deck not found" }, 404);
  }

  return c.json({ deck, isOwner });
});

deckRoutes.patch("/decks/:deckId", requireAuth, async (c) => {
  const user = c.get("user") as AuthUser;
  const deckIdCheck = uuidParam.safeParse(c.req.param("deckId"));
  if (!deckIdCheck.success) return c.json({ error: "Invalid deck ID" }, 400);
  const deckId = deckIdCheck.data;

  const body = await c.req.json();
  const parsed = updateDeckSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || "Invalid update data" }, 400);
  }

  const db = getDb();
  const { name, description, tags } = parsed.data;
  const rows = await db`
    UPDATE decks
    SET
      name = COALESCE(${name ?? null}, name),
      description = CASE WHEN ${description !== undefined} THEN ${description ?? null} ELSE description END,
      tags = COALESCE(${tags ?? null}, tags),
      updated_at = NOW()
    WHERE id = ${deckId}::uuid AND user_id = ${user.id}
    RETURNING *
  `;

  if (rows.length === 0) {
    return c.json({ error: "Deck not found or access denied" }, 404);
  }
  return c.json({ deck: rows[0] });
});

deckRoutes.delete("/decks/:deckId", requireAuth, async (c) => {
  const user = c.get("user") as AuthUser;
  const deckIdCheck = uuidParam.safeParse(c.req.param("deckId"));
  if (!deckIdCheck.success) return c.json({ error: "Invalid deck ID" }, 400);
  const deckId = deckIdCheck.data;

  if (!(await isDeckOwner(user.id, deckId))) {
    return c.json({ error: "Deck not found or access denied" }, 404);
  }

  const db = getDb();
  const uploads = await db`
    SELECT storage_key FROM uploads
    WHERE deck_id = ${deckId}::uuid AND user_id = ${user.id} AND storage_key IS NOT NULL AND file_deleted = FALSE
  `;

  for (const row of uploads as Array<{ storage_key: string }>) {
    try {
      await deleteFromStorage(row.storage_key);
    } catch (err) {
      console.warn("Storage cleanup warning on deck delete:", err);
    }
  }

  await db`DELETE FROM decks WHERE id = ${deckId}::uuid AND user_id = ${user.id}`;
  return c.json({ success: true });
});

deckRoutes.post("/decks/:deckId/duplicate", requireAuth, async (c) => {
  const user = c.get("user") as AuthUser;
  const deckIdCheck = uuidParam.safeParse(c.req.param("deckId"));
  if (!deckIdCheck.success) return c.json({ error: "Invalid deck ID" }, 400);
  const deckId = deckIdCheck.data;

  const limitError = (await checkDeckCreationLimit(user.id)) || (await checkDeckTotalCap(user.id));
  if (limitError) {
    return c.json({ error: limitError, code: "DECK_LIMIT_EXCEEDED", retryable: true }, 429);
  }

  const access = await canAccessDeck(user.id, deckId);
  if (!access.allowed) {
    return c.json({ error: "Deck not found" }, 404);
  }

  const db = getDb();
  const [deckRows, sourceCards] = await Promise.all([
    db`SELECT * FROM decks WHERE id = ${deckId}::uuid LIMIT 1`,
    db`SELECT * FROM cards WHERE deck_id = ${deckId}::uuid ORDER BY position ASC`,
  ]);
  const sourceDeck = deckRows[0] as any;

  const [newDeck] = (await db`
    INSERT INTO decks (user_id, name, description, tags)
    VALUES (${user.id}, ${`${sourceDeck.name} (Copy)`}, ${sourceDeck.description}, ${sourceDeck.tags || []})
    RETURNING *
  `) as Array<any>;

  if (sourceCards.length > 0) {
    await insertCardsBatch(db, newDeck.id, null, sourceCards as any[]);
  }

  const [finalDeck] = await db`SELECT * FROM decks WHERE id = ${newDeck.id}::uuid`;
  return c.json({ deck: finalDeck }, 201);
});

deckRoutes.get("/decks/:deckId/export", requireAuth, async (c) => {
  const user = c.get("user") as AuthUser;
  const deckIdCheck = uuidParam.safeParse(c.req.param("deckId"));
  if (!deckIdCheck.success) return c.json({ error: "Invalid deck ID" }, 400);
  const deckId = deckIdCheck.data;
  const format = c.req.query("format") || "json";

  const access = await canAccessDeck(user.id, deckId);
  if (!access.allowed) {
    return c.json({ error: "Deck not found" }, 404);
  }

  const db = getDb();
  const [deckRows, cards] = (await Promise.all([
    db`SELECT id, name, description, tags, created_at FROM decks WHERE id = ${deckId}::uuid`,
    db`
      SELECT question, answer, explanation, card_type, options, correct_option_index, tags
      FROM cards WHERE deck_id = ${deckId}::uuid ORDER BY position ASC
    `,
  ])) as [Array<any>, Array<any>];
  const deck = deckRows[0];

  if (format === "csv") {
    // Quote per RFC-4180 and neutralize spreadsheet formula injection
    // (=, +, -, @, tab, CR at start of a cell would otherwise execute in Excel/Sheets)
    const esc = (s: string) => {
      let v = String(s || "").replace(/"/g, '""');
      if (/^[=+\-@\t\r]/.test(v)) v = `'${v}`;
      return `"${v}"`;
    };
    const header = "question,answer,explanation,tags";
    const rows = cards.map((card) =>
      [esc(card.question), esc(card.answer), esc(card.explanation || ""), esc((card.tags || []).join(";"))].join(",")
    );
    const csv = [header, ...rows].join("\n");
    return new Response(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${deck.name.replace(/[^a-zA-Z0-9_-]/g, "_")}.csv"`,
      },
    });
  }

  return c.json({ deck, cards });
});
