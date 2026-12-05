import { Hono } from "hono";
import { lookupPublicShareByToken } from "../server/routes/og.js";
import { renderSharedDeckMetaHtml } from "../server/og/renderOg.js";

const shareMetaApp = new Hono();

shareMetaApp.get("*", async (c) => {
  const queryToken = (c.req.query("token") || "").trim();
  const pathMatch = c.req.path.match(/^\/shared\/([^/?#]+)/);
  const token = queryToken || (pathMatch?.[1] ? decodeURIComponent(pathMatch[1]) : "");
  const url = new URL(c.req.url);
  const proto = c.req.header("x-forwarded-proto") || url.protocol.replace(":", "") || "https";
  const host = c.req.header("x-forwarded-host") || c.req.header("host") || url.host || "cachedeck.vercel.app";
  const origin = `${proto}://${host}`;

  const deck = token
    ? await lookupPublicShareByToken(token).catch(() => null)
    : null;

  const html = renderSharedDeckMetaHtml({ origin, token: token || "deck", deck });
  return new Response(html, {
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "public, max-age=60, s-maxage=300, stale-while-revalidate=3600",
    },
  });
});

export default shareMetaApp;
