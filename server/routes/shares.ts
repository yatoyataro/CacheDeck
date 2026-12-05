import crypto from "node:crypto";
import { Hono } from "hono";
import { z } from "zod";
import { requireAuth, type AuthUser } from "../auth.js";
import { getDb, isDeckOwner } from "../db.js";

export const shareRoutes = new Hono();

const createShareSchema = z.object({
  deckId: z.string().uuid(),
  expiresInDays: z.number().int().min(1).max(365).optional(),
});

const uuidParam = z.string().uuid("Invalid deck ID");

shareRoutes.post("/shares", requireAuth, async (c) => {
  const user = c.get("user") as AuthUser;
  const body = await c.req.json();
  const parsed = createShareSchema.safeParse(body);

  if (!parsed.success) {
    return c.json({ error: "Invalid share payload" }, 400);
  }

  const { deckId, expiresInDays } = parsed.data;
  if (!(await isDeckOwner(user.id, deckId))) {
    return c.json({ error: "Deck not found or you do not own this deck" }, 404);
  }

  const db = getDb();
  const existing = (await db`
    SELECT share_token FROM deck_shares
    WHERE deck_id = ${deckId}::uuid AND owner_id = ${user.id} AND is_public = TRUE
      AND (expires_at IS NULL OR expires_at > NOW())
    LIMIT 1
  `) as Array<{ share_token: string }>;

  if (existing.length > 0) {
    return c.json({ share_token: existing[0].share_token });
  }

  const shareToken = crypto.randomBytes(12).toString("base64url");
  const expiresAt = expiresInDays
    ? new Date(Date.now() + expiresInDays * 86_400_000).toISOString()
    : null;

  await db`
    INSERT INTO deck_shares (deck_id, owner_id, share_token, is_public, expires_at)
    VALUES (${deckId}::uuid, ${user.id}, ${shareToken}, TRUE, ${expiresAt})
  `;

  return c.json({ share_token: shareToken }, 201);
});

shareRoutes.get("/shares/deck/:deckId", requireAuth, async (c) => {
  const user = c.get("user") as AuthUser;
  const deckIdCheck = uuidParam.safeParse(c.req.param("deckId"));
  if (!deckIdCheck.success) return c.json({ error: "Invalid deck ID" }, 400);

  const db = getDb();
  const rows = (await db`
    SELECT share_token FROM deck_shares
    WHERE deck_id = ${deckIdCheck.data}::uuid
      AND owner_id = ${user.id}
      AND is_public = TRUE
      AND (expires_at IS NULL OR expires_at > NOW())
    LIMIT 1
  `) as Array<{ share_token: string }>;

  return c.json({ share_token: rows[0]?.share_token || null });
});

shareRoutes.delete("/shares/deck/:deckId", requireAuth, async (c) => {
  const user = c.get("user") as AuthUser;
  const deckIdCheck = uuidParam.safeParse(c.req.param("deckId"));
  if (!deckIdCheck.success) return c.json({ error: "Invalid deck ID" }, 400);

  const db = getDb();
  await db`
    UPDATE deck_shares
    SET is_public = FALSE
    WHERE deck_id = ${deckIdCheck.data}::uuid AND owner_id = ${user.id}
  `;
  return c.json({ success: true });
});

shareRoutes.get("/shares/public/:token", async (c) => {
  const token = c.req.param("token");
  if (!token || token.length < 10 || token.length > 64) {
    return c.json({ error: "Invalid share token" }, 404);
  }

  const db = getDb();
  const rows = (await db`
    SELECT
      ds.id, ds.deck_id, ds.owner_id, ds.share_token, ds.is_public,
      ds.created_at, ds.expires_at, ds.view_count,
      d.name AS deck_name, d.description AS deck_description, d.card_count,
      COALESCE(up.display_name, 'Deck Owner') AS owner_name
    FROM deck_shares ds
    JOIN decks d ON d.id = ds.deck_id
    LEFT JOIN user_profiles up ON up.id = d.user_id
    WHERE ds.share_token = ${token}
      AND ds.is_public = TRUE
      AND (ds.expires_at IS NULL OR ds.expires_at > NOW())
    LIMIT 1
  `) as Array<any>;

  if (rows.length === 0) {
    return c.json({ error: "Share link not found or expired" }, 404);
  }

  const r = rows[0];
  c.header("Cache-Control", "public, max-age=30, s-maxage=60, stale-while-revalidate=300");
  return c.json({
    share: {
      id: r.id,
      deck_id: r.deck_id,
      share_token: r.share_token,
      is_public: r.is_public,
      created_at: r.created_at,
      expires_at: r.expires_at,
      view_count: r.view_count,
    },
    deck: {
      id: r.deck_id,
      name: r.deck_name,
      description: r.deck_description,
      card_count: r.card_count,
      owner_name: r.owner_name,
    },
  });
});

shareRoutes.post("/shares/public/:token/add", requireAuth, async (c) => {
  const user = c.get("user") as AuthUser;
  const token = c.req.param("token");
  if (!token || token.length < 10 || token.length > 64) {
    return c.json({ error: "Invalid share token" }, 404);
  }
  const db = getDb();

  const rows = (await db`
    SELECT ds.id AS share_id, ds.deck_id, d.user_id AS owner_id
    FROM deck_shares ds
    JOIN decks d ON d.id = ds.deck_id
    WHERE ds.share_token = ${token}
      AND ds.is_public = TRUE
      AND (ds.expires_at IS NULL OR ds.expires_at > NOW())
    LIMIT 1
  `) as Array<{ share_id: string; deck_id: string; owner_id: string }>;

  if (rows.length === 0) {
    return c.json({ error: "Share link not found or has expired" }, 404);
  }

  const share = rows[0];
  if (share.owner_id === user.id) {
    return c.json({ error: "You already own this deck" }, 400);
  }

  const [access] = await db`
    INSERT INTO shared_deck_access (share_id, deck_id, user_id, owner_id)
    VALUES (${share.share_id}::uuid, ${share.deck_id}::uuid, ${user.id}, ${share.owner_id})
    ON CONFLICT (user_id, deck_id) DO UPDATE SET accessed_at = shared_deck_access.accessed_at
    RETURNING *
  `;

  return c.json({ access }, 201);
});

shareRoutes.get("/shares/mine", requireAuth, async (c) => {
  const user = c.get("user") as AuthUser;
  const db = getDb();

  const sharedDecks = await db`
    SELECT
      sda.id AS access_id,
      sda.user_id,
      sda.accessed_at,
      sda.last_studied_at,
      d.id AS deck_id,
      d.name AS deck_name,
      d.description AS deck_description,
      d.card_count,
      d.created_at AS deck_created_at,
      d.updated_at AS deck_updated_at,
      d.user_id AS owner_id,
      ds.share_token,
      ds.created_at AS shared_at,
      COALESCE(up.display_name, 'Deck Owner') AS owner_name
    FROM shared_deck_access sda
    JOIN decks d ON d.id = sda.deck_id
    JOIN deck_shares ds ON ds.id = sda.share_id
    LEFT JOIN user_profiles up ON up.id = d.user_id
    WHERE sda.user_id = ${user.id}
      AND ds.is_public = TRUE
      AND (ds.expires_at IS NULL OR ds.expires_at > NOW())
    ORDER BY sda.accessed_at DESC
  `;

  return c.json({ sharedDecks });
});

shareRoutes.delete("/shares/mine/:deckId", requireAuth, async (c) => {
  const user = c.get("user") as AuthUser;
  const deckIdCheck = uuidParam.safeParse(c.req.param("deckId"));
  if (!deckIdCheck.success) return c.json({ error: "Invalid deck ID" }, 400);

  const db = getDb();
  await db`
    DELETE FROM shared_deck_access
    WHERE user_id = ${user.id} AND deck_id = ${deckIdCheck.data}::uuid
  `;
  return c.json({ success: true });
});
