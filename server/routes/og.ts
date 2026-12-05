import { Hono } from "hono";
import { getDb } from "../db.js";
import { logWarn } from "../logger.js";
import {
  renderDeckOgPng,
  renderHomeOgPng,
  renderSharedDeckMetaHtml,
} from "../og/renderOg.js";

export const ogRoutes = new Hono();

interface PublicShareSummary {
  name: string;
  description: string | null;
  cardCount: number;
  ownerName: string;
}

export async function lookupPublicShareByToken(
  token: string
): Promise<PublicShareSummary | null> {
  if (!token || token.length < 6 || token.length > 64) {
    return null;
  }

  const db = getDb();
  const rows = (await db`
    SELECT
      d.name AS deck_name,
      d.description AS deck_description,
      d.card_count,
      COALESCE(up.display_name, 'Deck Owner') AS owner_name
    FROM deck_shares ds
    JOIN decks d ON d.id = ds.deck_id
    LEFT JOIN user_profiles up ON up.id = d.user_id
    WHERE ds.share_token = ${token}
      AND ds.is_public = TRUE
      AND (ds.expires_at IS NULL OR ds.expires_at > NOW())
    LIMIT 1
  `) as Array<{
    deck_name: string;
    deck_description: string | null;
    card_count: number;
    owner_name: string;
  }>;

  if (rows.length === 0) return null;
  const r = rows[0];
  return {
    name: r.deck_name,
    description: r.deck_description,
    cardCount: Number(r.card_count) || 0,
    ownerName: r.owner_name || "Deck Owner",
  };
}

ogRoutes.get("/og/deck/:tokenPng", async (c) => {
  const raw = c.req.param("tokenPng") || "";
  const token = raw.replace(/\.png$/i, "");

  let deck: PublicShareSummary | null = null;
  try {
    deck = await lookupPublicShareByToken(token);
  } catch (err) {
    logWarn("og.deck.lookup_failed", {
      tokenLength: token.length,
      error: err instanceof Error ? err.message : String(err),
    });
  }

  const png = deck ? await renderDeckOgPng(deck) : await renderHomeOgPng();

  return new Response(Buffer.from(png), {
    status: 200,
    headers: {
      "Content-Type": "image/png",
      "Cache-Control": "public, max-age=300, s-maxage=86400, stale-while-revalidate=604800",
    },
  });
});

ogRoutes.get("/og/shared/:token", async (c) => {
  const token = c.req.param("token") || "";
  const url = new URL(c.req.url);
  const proto = c.req.header("x-forwarded-proto") || url.protocol.replace(":", "") || "https";
  const host = c.req.header("x-forwarded-host") || c.req.header("host") || url.host || "cachedeck.vercel.app";
  const origin = `${proto}://${host}`;

  let deck: PublicShareSummary | null = null;
  try {
    deck = await lookupPublicShareByToken(token);
  } catch (err) {
    logWarn("og.shared.lookup_failed", {
      tokenLength: token.length,
      error: err instanceof Error ? err.message : String(err),
    });
  }

  const html = renderSharedDeckMetaHtml({ origin, token, deck });
  return new Response(html, {
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "public, max-age=60, s-maxage=300, stale-while-revalidate=3600",
    },
  });
});
