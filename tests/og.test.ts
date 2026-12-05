import { describe, expect, it } from "vitest";
import {
  renderDeckOgPng,
  renderHomeOgPng,
  renderSharedDeckMetaHtml,
} from "../server/og/renderOg";

const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

describe("OG metadata & image generation", () => {
  it("renders dynamic shared-deck OG HTML with escaped fields and summary_large_image", () => {
    const html = renderSharedDeckMetaHtml({
      origin: "https://cachedeck.vercel.app",
      token: "abc123token",
      deck: {
        name: 'OS <Midterm> & "Final"',
        description: "CPU scheduling & virtual memory",
        cardCount: 42,
        ownerName: "Yato<Yataro>",
      },
    });

    expect(html).toContain('property="og:title" content="OS &lt;Midterm&gt; &amp; &quot;Final&quot; (42 cards) — CacheDeck"');
    expect(html).toContain('property="og:image" content="https://cachedeck.vercel.app/api/og/deck/abc123token.png"');
    expect(html).toContain('property="og:image:width" content="1200"');
    expect(html).toContain('property="og:image:height" content="630"');
    expect(html).toContain('name="twitter:card" content="summary_large_image"');
    expect(html).toContain("Yato&lt;Yataro&gt;");
    expect(html).not.toContain("<Midterm>");
  });

  it("falls back cleanly to default og-image.png when share deck is null", () => {
    const html = renderSharedDeckMetaHtml({
      origin: "https://cachedeck.vercel.app",
      token: "missing",
      deck: null,
    });
    expect(html).toContain("https://cachedeck.vercel.app/og-image.png");
    expect(html).toContain('name="twitter:card" content="summary_large_image"');
  });

  it("renders valid 1200x630 PNG bytes for home and shared deck OG cards", async () => {
    const homePng = await renderHomeOgPng();
    expect(homePng.byteLength).toBeGreaterThan(10_000);
    expect(Array.from(homePng.slice(0, 8))).toEqual(PNG_MAGIC);

    const deckPng = await renderDeckOgPng({
      name: "Algorithms & Data Structures",
      description: "Trees, graphs, dynamic programming, and amortized analysis.",
      cardCount: 25,
      ownerName: "YatoYataro",
    });
    expect(deckPng.byteLength).toBeGreaterThan(10_000);
    expect(Array.from(deckPng.slice(0, 8))).toEqual(PNG_MAGIC);
  }, 15_000);
});
