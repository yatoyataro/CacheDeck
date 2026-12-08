import { Hono } from "hono";
import { z } from "zod";
import { requireAuth, type AuthUser } from "../auth.js";
import { getDb } from "../db.js";
import { getEnv } from "../env.js";
import { deleteFromStorage } from "../storage.js";

export const profileRoutes = new Hono();

const preferencesSchema = z.object({
  theme: z.enum(["light", "dark", "system"]).optional(),
  autoAdvance: z.boolean().optional(),
  showFeedback: z.boolean().optional(),
  studyMode: z.enum(["flip", "multiple"]).optional(),
  cardsPerSession: z.number().int().min(5).max(100).optional(),
  shuffleCards: z.boolean().optional(),
});

const updateProfileSchema = z.object({
  display_name: z.string().trim().max(120).nullable().optional(),
  avatar_url: z
    .string()
    .trim()
    .max(500)
    .refine(
      (val) => !val || /^https:\/\//i.test(val),
      "Avatar URL must start with https://"
    )
    .nullable()
    .optional(),
  study_preferences: preferencesSchema.optional(),
});

profileRoutes.get("/profile", requireAuth, async (c) => {
  const user = c.get("user") as AuthUser;
  const db = getDb();

  let rows = await db`
    SELECT id, email, display_name, avatar_url, study_preferences, created_at, updated_at
    FROM user_profiles
    WHERE id = ${user.id}
    LIMIT 1
  `;

  if (rows.length === 0) {
    rows = await db`
      INSERT INTO user_profiles (id, email, display_name)
      VALUES (${user.id}, ${user.email}, ${user.name})
      ON CONFLICT (id) DO UPDATE SET
        email = COALESCE(user_profiles.email, EXCLUDED.email)
      RETURNING id, email, display_name, avatar_url, study_preferences, created_at, updated_at
    `;
  }

  return c.json({ profile: rows[0] });
});

profileRoutes.put("/profile", requireAuth, async (c) => {
  const user = c.get("user") as AuthUser;
  const body = await c.req.json();
  const parsed = updateProfileSchema.safeParse(body);

  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || "Invalid profile payload" }, 400);
  }

  const db = getDb();
  const { display_name, avatar_url, study_preferences } = parsed.data;

  const rows = await db`
    INSERT INTO user_profiles (id, email, display_name, avatar_url, study_preferences)
    VALUES (
      ${user.id},
      ${user.email},
      ${display_name !== undefined ? display_name ?? null : user.name},
      ${avatar_url !== undefined ? avatar_url || null : null},
      ${JSON.stringify(study_preferences ?? {})}::jsonb
    )
    ON CONFLICT (id) DO UPDATE SET
      display_name = CASE WHEN ${display_name !== undefined} THEN ${display_name ?? null} ELSE user_profiles.display_name END,
      avatar_url = CASE WHEN ${avatar_url !== undefined} THEN ${avatar_url || null} ELSE user_profiles.avatar_url END,
      study_preferences = CASE
        WHEN ${study_preferences !== undefined}
        THEN COALESCE(user_profiles.study_preferences, '{}'::jsonb) || ${JSON.stringify(study_preferences ?? {})}::jsonb
        ELSE user_profiles.study_preferences
      END,
      updated_at = NOW()
    RETURNING id, email, display_name, avatar_url, study_preferences, created_at, updated_at
  `;

  return c.json({ profile: rows[0] });
});

profileRoutes.delete("/profile", requireAuth, async (c) => {
  const user = c.get("user") as AuthUser;
  const db = getDb();

  // 1. Delete uploaded files in Neon Object Storage
  const uploads = await db`
    SELECT storage_key FROM uploads
    WHERE user_id = ${user.id} AND storage_key IS NOT NULL AND file_deleted = FALSE
  `;

  for (const row of uploads as Array<{ storage_key: string }>) {
    try {
      await deleteFromStorage(row.storage_key);
    } catch (err) {
      console.warn("Storage cleanup warning on account deletion:", err);
    }
  }

  // 2. Delete all user data across tables
  await db`DELETE FROM card_interactions WHERE user_id = ${user.id}`;
  await db`DELETE FROM user_card_stats WHERE user_id = ${user.id}`;
  await db`DELETE FROM study_sessions WHERE user_id = ${user.id}`;
  await db`DELETE FROM shared_deck_access WHERE user_id = ${user.id} OR owner_id = ${user.id}`;
  await db`DELETE FROM deck_shares WHERE owner_id = ${user.id}`;
  await db`DELETE FROM uploads WHERE user_id = ${user.id}`;
  await db`DELETE FROM decks WHERE user_id = ${user.id}`;
  await db`DELETE FROM user_profiles WHERE id = ${user.id}`;

  // 3. Best-effort deletion of the Neon Auth identity so "delete account"
  // severs login too, not just app data. Requires NEON_AUTH_API_KEY (Neon Auth
  // server API key); skipped with a warning when not configured.
  const authApiKey = (process.env.NEON_AUTH_API_KEY || "").trim();
  const { authBaseUrl } = getEnv();
  if (authApiKey && authBaseUrl) {
    try {
      const res = await fetch(`${authBaseUrl}/admin/remove-user`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${authApiKey}`,
        },
        body: JSON.stringify({ userId: user.id }),
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) {
        console.warn("Neon Auth user deletion returned non-OK:", res.status, { userId: user.id });
      }
    } catch (err) {
      console.warn("Neon Auth user deletion failed:", err instanceof Error ? err.message : err, { userId: user.id });
    }
  } else {
    console.warn("NEON_AUTH_API_KEY not configured — Neon Auth user was NOT deleted on account deletion.", { userId: user.id });
  }

  return c.json({ success: true });
});
