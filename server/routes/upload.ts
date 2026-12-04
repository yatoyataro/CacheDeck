import { Hono } from "hono";
import { z } from "zod";
import { requireAuth, type AuthUser } from "../auth.js";
import { getDb } from "../db.js";
import {
  buildStorageKey,
  deleteFromStorage,
  detectAndValidateFile,
  downloadBufferFromStorage,
  uploadBufferToStorage,
  type SupportedUploadKind,
} from "../storage.js";
import { extractTextFromBuffer } from "../ai/extractText.js";
import { generateCardsWithNim } from "../ai/nim.js";

export const uploadRoutes = new Hono();

const uuidParam = z.string().uuid("Invalid upload ID");

const aiOptionsSchema = z.object({
  preset: z.enum(["balanced", "fast", "deep"]).optional().default("balanced"),
  count: z.number().int().min(5).max(60).optional().default(20),
  difficulty: z.enum(["mixed", "foundational", "exam"]).optional().default("mixed"),
  cardStyle: z.enum(["multiple_choice", "flashcard", "mixed"]).optional().default("multiple_choice"),
});

const processNotesSchema = aiOptionsSchema.extend({
  notes: z.string().trim().min(50, "Notes must be at least 50 characters long").max(120_000),
  deckName: z.string().trim().min(1, "Deck name is required").max(255),
  deckDescription: z.string().trim().max(2000).nullable().optional(),
});

function kindToMime(kind: SupportedUploadKind): string {
  switch (kind) {
    case "pdf":
      return "application/pdf";
    case "docx":
      return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
    case "md":
      return "text/markdown";
    default:
      return "text/plain";
  }
}

function inferKindFromRecord(fileName: string, mimeType: string): SupportedUploadKind {
  const lower = fileName.toLowerCase();
  if (lower.endsWith(".pdf") || mimeType === "application/pdf") return "pdf";
  if (lower.endsWith(".docx") || mimeType.includes("wordprocessingml")) return "docx";
  if (lower.endsWith(".md") || mimeType.includes("markdown")) return "md";
  return "txt";
}

uploadRoutes.post("/upload/file", requireAuth, async (c) => {
  const user = c.get("user") as AuthUser;
  const formData = await c.req.formData();
  const file = formData.get("file");
  const deckName = String(formData.get("deckName") || "").trim();
  const deckDescription = String(formData.get("deckDescription") || "").trim() || null;

  if (!deckName) {
    return c.json({ error: "Deck name is required." }, 400);
  }
  if (!(file instanceof File)) {
    return c.json({ error: "Please attach a PDF, DOCX, TXT, or Markdown file." }, 400);
  }
  if (file.size > 20 * 1024 * 1024) {
    return c.json({ error: "File exceeds the 20 MB maximum size limit." }, 400);
  }

  const arrayBuffer = await file.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);
  const validation = detectAndValidateFile(file.name, file.type, buffer);

  if (validation.valid === false) {
    return c.json({ error: validation.error }, 400);
  }

  const db = getDb();
  const storageKey = buildStorageKey(user.id, validation.safeName);
  const mimeType = kindToMime(validation.kind);

  const [deck] = (await db`
    INSERT INTO decks (user_id, name, description)
    VALUES (${user.id}, ${deckName}, ${deckDescription})
    RETURNING *
  `) as Array<{ id: string }>;

  try {
    await uploadBufferToStorage(storageKey, buffer, mimeType);

    const [upload] = (await db`
      INSERT INTO uploads (
        user_id, deck_id, file_name, storage_key, file_size, mime_type, status, metadata
      )
      VALUES (
        ${user.id},
        ${deck.id}::uuid,
        ${validation.safeName},
        ${storageKey},
        ${buffer.length},
        ${mimeType},
        'pending',
        ${JSON.stringify({ kind: validation.kind, original_name: file.name })}::jsonb
      )
      RETURNING *
    `) as Array<any>;

    return c.json({ deck, upload }, 201);
  } catch (err) {
    // Rollback deck & storage object on failure
    await db`DELETE FROM decks WHERE id = ${deck.id}::uuid`.catch(() => {});
    await deleteFromStorage(storageKey).catch(() => {});
    throw err;
  }
});

uploadRoutes.post("/upload/:uploadId/process", requireAuth, async (c) => {
  const user = c.get("user") as AuthUser;
  const uploadIdCheck = uuidParam.safeParse(c.req.param("uploadId"));
  if (!uploadIdCheck.success) return c.json({ error: "Invalid upload ID" }, 400);
  const uploadId = uploadIdCheck.data;

  const rawBody = await c.req.json().catch(() => ({}));
  const aiOpts = aiOptionsSchema.safeParse(rawBody);
  const opts = aiOpts.success ? aiOpts.data : aiOptionsSchema.parse({});

  const db = getDb();
  const uploads = (await db`
    SELECT * FROM uploads
    WHERE id = ${uploadId}::uuid AND user_id = ${user.id}
    LIMIT 1
  `) as Array<any>;

  if (uploads.length === 0) {
    return c.json({ error: "Upload not found or access denied." }, 404);
  }
  const upload = uploads[0];

  if (!upload.storage_key) {
    return c.json({ error: "Upload storage key is missing." }, 400);
  }

  await db`
    UPDATE uploads SET status = 'processing', error_message = NULL
    WHERE id = ${uploadId}::uuid
  `;

  try {
    const buffer = await downloadBufferFromStorage(upload.storage_key);
    const kind = inferKindFromRecord(upload.file_name, upload.mime_type);
    const extracted = await extractTextFromBuffer(buffer, kind);

    const { cards, modelUsed } = await generateCardsWithNim({
      text: extracted.text,
      preset: opts.preset,
      targetCount: opts.count,
      difficulty: opts.difficulty,
      cardStyle: opts.cardStyle,
    });

    const createdCards: Array<any> = [];
    for (let i = 0; i < cards.length; i++) {
      const card = cards[i];
      const [inserted] = await db`
        INSERT INTO cards (
          deck_id, upload_id, question, answer, explanation, card_type,
          options, correct_option_index, tags, position, difficulty
        )
        VALUES (
          ${upload.deck_id}::uuid,
          ${uploadId}::uuid,
          ${card.question},
          ${card.answer},
          ${card.explanation || null},
          ${card.card_type},
          ${card.options ? JSON.stringify(card.options) : null}::jsonb,
          ${card.correct_option_index ?? null},
          ${card.tags},
          ${i},
          3
        )
        RETURNING *
      `;
      createdCards.push(inserted);
    }

    await db`
      UPDATE uploads
      SET
        status = 'completed',
        processed_at = NOW(),
        metadata = COALESCE(metadata, '{}'::jsonb) || ${JSON.stringify({
          model_used: modelUsed,
          cards_created: createdCards.length,
          extracted_chars: extracted.charCount,
          page_count: extracted.pageCount ?? null,
        })}::jsonb
      WHERE id = ${uploadId}::uuid
    `;

    return c.json({
      success: true,
      upload_id: uploadId,
      deck_id: upload.deck_id,
      cards_created: createdCards.length,
      model_used: modelUsed,
      cards: createdCards,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to process document";
    await db`
      UPDATE uploads
      SET status = 'failed', error_message = ${message}
      WHERE id = ${uploadId}::uuid
    `;
    return c.json({ error: message }, 500);
  }
});

uploadRoutes.post("/upload/process-notes", requireAuth, async (c) => {
  const user = c.get("user") as AuthUser;
  const body = await c.req.json();
  const parsed = processNotesSchema.safeParse(body);

  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || "Invalid notes payload" }, 400);
  }

  const { notes, deckName, deckDescription, preset, count, difficulty, cardStyle } = parsed.data;

  const { cards, modelUsed } = await generateCardsWithNim({
    text: notes,
    preset,
    targetCount: count,
    difficulty,
    cardStyle,
  });

  const db = getDb();
  const [deck] = (await db`
    INSERT INTO decks (user_id, name, description)
    VALUES (${user.id}, ${deckName}, ${deckDescription || null})
    RETURNING *
  `) as Array<{ id: string }>;

  const createdCards: Array<any> = [];
  for (let i = 0; i < cards.length; i++) {
    const card = cards[i];
    const [inserted] = await db`
      INSERT INTO cards (
        deck_id, question, answer, explanation, card_type,
        options, correct_option_index, tags, position, difficulty
      )
      VALUES (
        ${deck.id}::uuid,
        ${card.question},
        ${card.answer},
        ${card.explanation || null},
        ${card.card_type},
        ${card.options ? JSON.stringify(card.options) : null}::jsonb,
        ${card.correct_option_index ?? null},
        ${card.tags},
        ${i},
        3
      )
      RETURNING *
    `;
    createdCards.push(inserted);
  }

  return c.json(
    {
      success: true,
      deck_id: deck.id,
      cards_created: createdCards.length,
      model_used: modelUsed,
      cards: createdCards,
    },
    201
  );
});

uploadRoutes.post("/cleanup/files", requireAuth, async (c) => {
  const user = c.get("user") as AuthUser;
  const db = getDb();

  const oldUploads = (await db`
    SELECT id, file_name, storage_key
    FROM uploads
    WHERE user_id = ${user.id}
      AND created_at < NOW() - INTERVAL '2 days'
      AND (file_deleted IS NULL OR file_deleted = FALSE)
      AND storage_key IS NOT NULL
  `) as Array<{ id: string; file_name: string; storage_key: string }>;

  let deletedCount = 0;
  const errors: string[] = [];

  for (const row of oldUploads) {
    try {
      await deleteFromStorage(row.storage_key);
      await db`
        UPDATE uploads
        SET file_deleted = TRUE, file_deleted_at = NOW(), storage_key = NULL
        WHERE id = ${row.id}::uuid
      `;
      deletedCount++;
    } catch (err) {
      errors.push(`Failed to delete ${row.file_name}: ${err instanceof Error ? err.message : "unknown error"}`);
    }
  }

  return c.json({ deletedCount, errors });
});
