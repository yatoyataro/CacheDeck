import { Hono } from "hono";
import { z } from "zod";
import { requireAuth, type AuthUser } from "../auth.js";
import { getDb, insertCardsBatch } from "../db.js";
import { AppError, logError, logInfo } from "../logger.js";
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
import { checkDeckCreationLimit, checkDeckTotalCap } from "../ratelimit.js";

export const uploadRoutes = new Hono();

const uuidParam = z.string().uuid("Invalid upload ID");

const aiOptionsSchema = z.object({
  preset: z.enum(["balanced", "fast", "deep"]).optional().default("fast"),
  count: z.union([z.literal("auto"), z.number().int().min(5).max(60)]).optional().default(20),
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
  const requestId = c.get("requestId");
  const startMs = Date.now();

  const limitError = (await checkDeckCreationLimit(user.id)) || (await checkDeckTotalCap(user.id));
  if (limitError) {
    return c.json({ error: limitError, code: "DECK_LIMIT_EXCEEDED", stage: "upload", requestId, retryable: true }, 429);
  }

  const formData = await c.req.formData();
  const file = formData.get("file");
  const deckName = String(formData.get("deckName") || "").trim();
  const deckDescription = String(formData.get("deckDescription") || "").trim() || null;

  if (!deckName) {
    return c.json({ error: "Deck name is required.", code: "VALIDATION_ERROR", stage: "upload", requestId, retryable: false }, 400);
  }
  if (!(file instanceof File)) {
    return c.json({ error: "Please attach a PDF, DOCX, TXT, or Markdown file.", code: "VALIDATION_ERROR", stage: "upload", requestId, retryable: false }, 400);
  }
  if (file.size > 20 * 1024 * 1024) {
    return c.json({ error: "File exceeds the 20 MB maximum size limit.", code: "FILE_TOO_LARGE", stage: "upload", requestId, retryable: false }, 400);
  }

  const arrayBuffer = await file.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);
  const validation = detectAndValidateFile(file.name, file.type, buffer);

  if (validation.valid === false) {
    return c.json({ error: validation.error, code: "INVALID_FILE", stage: "upload", requestId, retryable: false }, 400);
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

    logInfo("upload.file.stored", {
      requestId,
      uploadId: upload.id,
      deckId: deck.id,
      kind: validation.kind,
      fileSize: buffer.length,
      durationMs: Date.now() - startMs,
    });

    return c.json({ deck, upload }, 201);
  } catch (err) {
    // Rollback deck & storage object on failure
    await db`DELETE FROM decks WHERE id = ${deck.id}::uuid`.catch(() => {});
    await deleteFromStorage(storageKey).catch(() => {});
    logError("upload.file.failed", err, { requestId, deckId: deck.id, durationMs: Date.now() - startMs });
    throw err instanceof AppError
      ? err
      : new AppError("Failed to store uploaded file in Neon Object Storage.", 502, "STORAGE_UPLOAD_ERROR", "upload", true);
  }
});

uploadRoutes.post("/upload/:uploadId/process", requireAuth, async (c) => {
  const user = c.get("user") as AuthUser;
  const requestId = c.get("requestId");
  const uploadIdCheck = uuidParam.safeParse(c.req.param("uploadId"));
  if (!uploadIdCheck.success) {
    return c.json({ error: "Invalid upload ID", code: "INVALID_UPLOAD_ID", stage: "validate", requestId, retryable: false }, 400);
  }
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
    return c.json({ error: "Upload not found or access denied.", code: "NOT_FOUND", stage: "validate", requestId, retryable: false }, 404);
  }
  const upload = uploads[0];

  if (!upload.storage_key) {
    return c.json({ error: "Upload storage key is missing.", code: "MISSING_STORAGE_KEY", stage: "validate", requestId, retryable: false }, 400);
  }

  // Atomic claim: only one concurrent request can transition this upload into
  // 'processing', so a double-submit can never run AI generation twice (billing).
  // A 'processing' row older than 10 minutes is considered crashed (lambda max
  // duration is 60s) and may be reclaimed.
  const claimed = (await db`
    UPDATE uploads SET status = 'processing', error_message = NULL
    WHERE id = ${uploadId}::uuid AND user_id = ${user.id}
      AND (
        status IN ('pending', 'failed')
        OR (status = 'processing' AND processed_at IS NULL AND created_at < NOW() - INTERVAL '10 minutes')
      )
    RETURNING *
  `) as Array<any>;

  if (claimed.length === 0) {
    // Someone else (or a previous request) owns this transition
    if (upload.status === "completed") {
      const existingCards = await db`
        SELECT * FROM cards WHERE upload_id = ${uploadId}::uuid ORDER BY position ASC
      `;
      return c.json({
        success: true,
        upload_id: uploadId,
        deck_id: upload.deck_id,
        cards_created: existingCards.length,
        model_used: upload.metadata?.model_used || "cached",
        fallback_used: false,
        cards: existingCards,
      });
    }
    if (upload.status === "processing") {
      return c.json(
        {
          error: "This upload is already being processed. Please wait for it to finish.",
          code: "UPLOAD_IN_PROGRESS",
          stage: "validate",
          requestId,
          retryable: true,
        },
        409
      );
    }
    return c.json({ error: "Upload not found or access denied.", code: "NOT_FOUND", stage: "validate", requestId, retryable: false }, 404);
  }
  const activeUpload = claimed[0];

  const totalStart = Date.now();
  let stage: "s3_download" | "text_extract" | "ai_generate" | "db_insert" = "s3_download";

  logInfo("upload.process.start", {
    requestId,
    uploadId,
    deckId: activeUpload.deck_id,
    preset: opts.preset,
    count: opts.count,
    difficulty: opts.difficulty,
    cardStyle: opts.cardStyle,
    fileSize: activeUpload.file_size,
  });

  try {
    const tDownload = Date.now();
    const buffer = await downloadBufferFromStorage(activeUpload.storage_key);
    logInfo("upload.process.downloaded", {
      requestId,
      uploadId,
      bytes: buffer.length,
      durationMs: Date.now() - tDownload,
    });

    stage = "text_extract";
    const tExtract = Date.now();
    const kind = inferKindFromRecord(activeUpload.file_name, activeUpload.mime_type);
    const extracted = await extractTextFromBuffer(buffer, kind);
    logInfo("upload.process.extracted", {
      requestId,
      uploadId,
      kind,
      charCount: extracted.charCount,
      pageCount: extracted.pageCount ?? null,
      durationMs: Date.now() - tExtract,
    });

    stage = "ai_generate";
    const tAi = Date.now();
    const { cards, modelUsed, fallbackUsed, partial } = await generateCardsWithNim({
      text: extracted.text,
      preset: opts.preset,
      targetCount: opts.count,
      difficulty: opts.difficulty,
      cardStyle: opts.cardStyle,
      requestId,
    });
    const aiMs = Date.now() - tAi;

    stage = "db_insert";
    const tDb = Date.now();
    const createdCards = await insertCardsBatch(db, activeUpload.deck_id, uploadId, cards);

    await db`
      UPDATE uploads
      SET
        status = 'completed',
        processed_at = NOW(),
        metadata = COALESCE(metadata, '{}'::jsonb) || ${JSON.stringify({
          model_used: modelUsed,
          fallback_used: fallbackUsed,
          partial: Boolean(partial),
          cards_created: createdCards.length,
          extracted_chars: extracted.charCount,
          page_count: extracted.pageCount ?? null,
        })}::jsonb
      WHERE id = ${uploadId}::uuid
    `;

    logInfo("upload.process.completed", {
      requestId,
      uploadId,
      deckId: activeUpload.deck_id,
      modelUsed,
      fallbackUsed,
      partial: Boolean(partial),
      cardsCreated: createdCards.length,
      aiMs,
      dbMs: Date.now() - tDb,
      totalMs: Date.now() - totalStart,
    });

    return c.json({
      success: true,
      upload_id: uploadId,
      deck_id: upload.deck_id,
      cards_created: createdCards.length,
      model_used: modelUsed,
      fallback_used: fallbackUsed,
      partial: Boolean(partial),
      cards: createdCards,
    });
  } catch (err) {
    const appErr =
      err instanceof AppError
        ? err
        : new AppError(
            err instanceof Error ? err.message : "Failed to process document",
            500,
            "UPLOAD_PROCESS_ERROR",
            stage,
            true
          );

    logError("upload.process.failed", appErr, {
      requestId,
      uploadId,
      deckId: activeUpload.deck_id,
      stage: appErr.stage || stage,
      durationMs: Date.now() - totalStart,
    });

    await db`
      UPDATE uploads
      SET status = 'failed', error_message = ${appErr.message}
      WHERE id = ${uploadId}::uuid
    `.catch(() => {});

    return c.json(
      {
        error: appErr.message,
        code: appErr.code,
        stage: appErr.stage || stage,
        requestId,
        retryable: appErr.retryable,
      },
      appErr.status as any
    );
  }
});

uploadRoutes.post("/upload/process-notes", requireAuth, async (c) => {
  const user = c.get("user") as AuthUser;
  const requestId = c.get("requestId");
  const startMs = Date.now();

  const limitError = (await checkDeckCreationLimit(user.id)) || (await checkDeckTotalCap(user.id));
  if (limitError) {
    return c.json({ error: limitError, code: "DECK_LIMIT_EXCEEDED", stage: "validate", requestId, retryable: true }, 429);
  }

  const body = await c.req.json().catch(() => ({}));
  const parsed = processNotesSchema.safeParse(body);

  if (!parsed.success) {
    return c.json(
      {
        error: parsed.error.issues[0]?.message || "Invalid notes payload",
        code: "VALIDATION_ERROR",
        stage: "validate",
        requestId,
        retryable: false,
      },
      400
    );
  }

  const { notes, deckName, deckDescription, preset, count, difficulty, cardStyle } = parsed.data;

  const { cards, modelUsed, fallbackUsed, partial } = await generateCardsWithNim({
    text: notes,
    preset,
    targetCount: count,
    difficulty,
    cardStyle,
    requestId,
  });

  const db = getDb();
  const [deck] = (await db`
    INSERT INTO decks (user_id, name, description)
    VALUES (${user.id}, ${deckName}, ${deckDescription || null})
    RETURNING *
  `) as Array<{ id: string }>;

  const createdCards = await insertCardsBatch(db, deck.id, null, cards);

  logInfo("upload.notes.completed", {
    requestId,
    deckId: deck.id,
    modelUsed,
    fallbackUsed,
    partial: Boolean(partial),
    cardsCreated: createdCards.length,
    durationMs: Date.now() - startMs,
  });

  return c.json(
    {
      success: true,
      deck_id: deck.id,
      cards_created: createdCards.length,
      model_used: modelUsed,
      fallback_used: fallbackUsed,
      partial: Boolean(partial),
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
