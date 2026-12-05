import fs from "node:fs/promises";
import path from "node:path";
import satori from "satori";
import { initWasm, Resvg } from "@resvg/resvg-wasm";

const CACHE_ORIGIN = "https://cachedeck.vercel.app";

const LOGO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none">
  <defs>
    <linearGradient id="cdBaseGrad" x1="6" y1="4" x2="58" y2="60" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#172236"/>
      <stop offset="55%" stop-color="#0E1525"/>
      <stop offset="100%" stop-color="#080C16"/>
    </linearGradient>
    <radialGradient id="cdAmbientGlow" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(18 14) rotate(45) scale(46)">
      <stop offset="0%" stop-color="#14B8A6" stop-opacity="0.22"/>
      <stop offset="60%" stop-color="#0EA5E9" stop-opacity="0.06"/>
      <stop offset="100%" stop-color="#080C16" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="cdBackCardGrad" x1="16" y1="12" x2="46" y2="48" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#2DD4BF"/>
      <stop offset="100%" stop-color="#0891B2"/>
    </linearGradient>
    <linearGradient id="cdFrontCardGrad" x1="18" y1="14" x2="48" y2="52" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#FCD34D"/>
      <stop offset="48%" stop-color="#F59E0B"/>
      <stop offset="100%" stop-color="#EA580C"/>
    </linearGradient>
    <filter id="cdCardShadow" x="11" y="11" width="44" height="50" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB">
      <feDropShadow dx="-1.5" dy="3" stdDeviation="2.5" flood-color="#030712" flood-opacity="0.45"/>
    </filter>
  </defs>
  <path d="M32 2 C49.5 2 55.2 2 58.6 5.4 C62 8.8 62 14.5 62 32 C62 49.5 62 55.2 58.6 58.6 C55.2 62 49.5 62 32 62 C14.5 62 8.8 62 5.4 58.6 C2 55.2 2 49.5 2 32 C2 14.5 2 8.8 5.4 5.4 C8.8 2 14.5 2 32 2 Z" fill="url(#cdBaseGrad)"/>
  <path d="M32 2 C49.5 2 55.2 2 58.6 5.4 C62 8.8 62 14.5 62 32 C62 49.5 62 55.2 58.6 58.6 C55.2 62 49.5 62 32 62 C14.5 62 8.8 62 5.4 58.6 C2 55.2 2 49.5 2 32 C2 14.5 2 8.8 5.4 5.4 C8.8 2 14.5 2 32 2 Z" fill="url(#cdAmbientGlow)"/>
  <path d="M32 2.6 C49.2 2.6 54.8 2.6 58.1 5.9 C61.4 9.2 61.4 14.8 61.4 32 C61.4 49.2 61.4 54.8 58.1 58.1 C54.8 61.4 49.2 61.4 32 61.4 C14.8 61.4 9.2 61.4 5.9 58.1 C2.6 54.8 2.6 49.2 2.6 32 C2.6 14.8 2.6 9.2 5.9 5.9 C9.2 2.6 14.8 2.6 32 2.6 Z" stroke="#FFFFFF" stroke-opacity="0.14" stroke-width="1.2"/>
  <g transform="rotate(-10 31 32)">
    <rect x="16" y="14" width="29" height="35" rx="6.5" fill="url(#cdBackCardGrad)" fill-opacity="0.88"/>
    <rect x="16.45" y="14.45" width="28.1" height="34.1" rx="6.05" stroke="#FFFFFF" stroke-opacity="0.3" stroke-width="0.9"/>
  </g>
  <g transform="rotate(5 34 33)" filter="url(#cdCardShadow)">
    <rect x="19" y="15" width="29" height="35" rx="6.5" fill="url(#cdFrontCardGrad)"/>
    <rect x="19.45" y="15.45" width="28.1" height="34.1" rx="6.05" stroke="#FFFFFF" stroke-opacity="0.38" stroke-width="0.9"/>
    <path d="M35.2 23.2 L27.3 33.8 C27.0 34.2 27.3 34.8 27.8 34.8 H32.6 L30.7 42.3 C30.5 42.9 31.3 43.3 31.7 42.8 L39.7 32.1 C40.0 31.7 39.7 31.1 39.2 31.1 H34.4 L36.2 23.7 C36.4 23.1 35.6 22.7 35.2 23.2 Z" fill="#FFFFFF"/>
  </g>
</svg>`;

let wasmInitPromise: Promise<void> | null = null;
let fontsPromise: Promise<{ display: ArrayBuffer; body: ArrayBuffer }> | null = null;
let logoDataUriCache: string | null = null;

async function ensureWasm(): Promise<void> {
  if (!wasmInitPromise) {
    wasmInitPromise = (async () => {
      const localWasm = path.join(process.cwd(), "node_modules/@resvg/resvg-wasm/index_bg.wasm");
      let bytes: Uint8Array;
      try {
        bytes = new Uint8Array(await fs.readFile(localWasm));
      } catch {
        const res = await fetch("https://cdn.jsdelivr.net/npm/@resvg/resvg-wasm/index_bg.wasm");
        if (!res.ok) throw new Error(`Failed to load resvg wasm (${res.status})`);
        bytes = new Uint8Array(await res.arrayBuffer());
      }
      await initWasm(bytes);
    })().catch((err) => {
      wasmInitPromise = null;
      throw err;
    });
  }
  await wasmInitPromise;
}

async function loadFontFile(fileName: string, remoteUrl: string): Promise<ArrayBuffer> {
  const localPath = path.join(process.cwd(), "public/fonts", fileName);
  try {
    const buf = await fs.readFile(localPath);
    return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  } catch {
    const res = await fetch(remoteUrl);
    if (!res.ok) throw new Error(`Failed to fetch font ${fileName} (${res.status})`);
    return res.arrayBuffer();
  }
}

async function getFonts(): Promise<{ display: ArrayBuffer; body: ArrayBuffer }> {
  if (!fontsPromise) {
    fontsPromise = Promise.all([
      loadFontFile(
        "PlusJakartaSans-Bold.woff",
        `${CACHE_ORIGIN}/fonts/PlusJakartaSans-Bold.woff`
      ),
      loadFontFile("Inter-Medium.woff", `${CACHE_ORIGIN}/fonts/Inter-Medium.woff`),
    ])
      .then(([display, body]) => ({ display, body }))
      .catch((err) => {
        fontsPromise = null;
        throw err;
      });
  }
  return fontsPromise;
}

async function getLogoDataUri(): Promise<string> {
  if (logoDataUriCache) return logoDataUriCache;
  await ensureWasm();
  const resvg = new Resvg(LOGO_SVG, {
    fitTo: { mode: "width", value: 128 },
  });
  const png = resvg.render().asPng();
  logoDataUriCache = `data:image/png;base64,${Buffer.from(png).toString("base64")}`;
  return logoDataUriCache;
}

function clampText(text: string, maxLen: number): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1).trimEnd()}…`;
}

export function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

async function renderSatoriToPng(element: any): Promise<Uint8Array> {
  await ensureWasm();
  const fonts = await getFonts();
  const svg = await satori(element, {
    width: 1200,
    height: 630,
    fonts: [
      {
        name: "Plus Jakarta Sans",
        data: fonts.display,
        weight: 700,
        style: "normal",
      },
      {
        name: "Inter",
        data: fonts.body,
        weight: 500,
        style: "normal",
      },
    ],
  });

  const resvg = new Resvg(svg, {
    fitTo: { mode: "width", value: 1200 },
  });
  return resvg.render().asPng();
}

export async function renderLogoPng(width: number, svgOverride?: string): Promise<Uint8Array> {
  await ensureWasm();
  const resvg = new Resvg(svgOverride || LOGO_SVG, {
    fitTo: { mode: "width", value: width },
  });
  return resvg.render().asPng();
}

export async function renderHomeOgPng(): Promise<Uint8Array> {
  const logoUri = await getLogoDataUri();

  const pill = (text: string, accent = false, marginRight = 12) => ({
    type: "div",
    props: {
      style: {
        display: "flex",
        alignItems: "center",
        paddingTop: 9,
        paddingBottom: 9,
        paddingLeft: 18,
        paddingRight: 18,
        borderRadius: 999,
        backgroundColor: accent ? "rgba(245, 158, 11, 0.14)" : "rgba(255, 255, 255, 0.06)",
        border: accent
          ? "1px solid rgba(251, 191, 36, 0.38)"
          : "1px solid rgba(255, 255, 255, 0.12)",
        color: accent ? "#FCD34D" : "#E2E8F0",
        fontSize: 17,
        fontFamily: "Inter",
        marginRight,
      },
      children: text,
    },
  });

  const tree = {
    type: "div",
    props: {
      style: {
        width: 1200,
        height: 630,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: "#090E1A",
        backgroundImage:
          "radial-gradient(circle at 16% 18%, rgba(20, 184, 166, 0.24) 0%, transparent 45%), radial-gradient(circle at 86% 82%, rgba(245, 158, 11, 0.22) 0%, transparent 48%)",
        color: "#F8FAFC",
        fontFamily: "Inter",
      },
      children: {
        type: "div",
        props: {
          style: {
            width: 1080,
            height: 522,
            display: "flex",
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
          },
          children: [
            // Left column (640px)
            {
              type: "div",
              props: {
                style: {
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "space-between",
                  width: 640,
                  height: 500,
                },
                children: [
                  // Brand header
                  {
                    type: "div",
                    props: {
                      style: { display: "flex", alignItems: "center" },
                      children: [
                        {
                          type: "img",
                          props: {
                            src: logoUri,
                            width: 64,
                            height: 64,
                            style: { borderRadius: 16, marginRight: 18 },
                          },
                        },
                        {
                          type: "div",
                          props: {
                            style: { display: "flex", flexDirection: "column" },
                            children: [
                              {
                                type: "div",
                                props: {
                                  style: {
                                    display: "flex",
                                    fontFamily: "Plus Jakarta Sans",
                                    fontSize: 32,
                                    fontWeight: 700,
                                    letterSpacing: -0.5,
                                  },
                                  children: [
                                    {
                                      type: "span",
                                      props: { style: { color: "#F59E0B" }, children: "Cache" },
                                    },
                                    {
                                      type: "span",
                                      props: { style: { color: "#F8FAFC" }, children: "Deck" },
                                    },
                                  ],
                                },
                              },
                              {
                                type: "div",
                                props: {
                                  style: {
                                    display: "flex",
                                    fontSize: 13,
                                    letterSpacing: 2.2,
                                    color: "#94A3B8",
                                    marginTop: 2,
                                  },
                                  children: "SMART STUDY STUDIO",
                                },
                              },
                            ],
                          },
                        },
                      ],
                    },
                  },

                  // Hero copy
                  {
                    type: "div",
                    props: {
                      style: { display: "flex", flexDirection: "column" },
                      children: [
                        {
                          type: "div",
                          props: {
                            style: {
                              display: "flex",
                              fontFamily: "Plus Jakarta Sans",
                              fontSize: 54,
                              fontWeight: 700,
                              lineHeight: 1.08,
                              letterSpacing: -1.3,
                              color: "#FFFFFF",
                            },
                            children: "Turn any notes into effortless recall.",
                          },
                        },
                        {
                          type: "div",
                          props: {
                            style: {
                              display: "flex",
                              fontSize: 21,
                              lineHeight: 1.45,
                              color: "#94A3B8",
                              marginTop: 20,
                            },
                            children:
                              "Upload PDFs, DOCX, or notes to generate 3D flashcards & smart quizzes powered by NVIDIA NIM and SM-2 spaced repetition.",
                          },
                        },
                      ],
                    },
                  },

                  // Feature pills
                  {
                    type: "div",
                    props: {
                      style: { display: "flex", flexDirection: "row", alignItems: "center" },
                      children: [
                        pill("PDF / DOCX / Notes", false, 12),
                        pill("NVIDIA NIM AI", true, 12),
                        pill("SM-2 Recall", false, 0),
                      ],
                    },
                  },
                ],
              },
            },

            // Right column: Layered flashcard visual (390px)
            {
              type: "div",
              props: {
                style: {
                  display: "flex",
                  position: "relative",
                  width: 390,
                  height: 440,
                  alignItems: "center",
                  justifyContent: "center",
                },
                children: [
                  {
                    type: "div",
                    props: {
                      style: {
                        position: "absolute",
                        width: 318,
                        height: 388,
                        borderRadius: 28,
                        backgroundColor: "rgba(20, 184, 166, 0.14)",
                        border: "1px solid rgba(45, 212, 191, 0.35)",
                        transform: "rotate(-7deg) translate(-14px, -8px)",
                        display: "flex",
                      },
                    },
                  },
                  {
                    type: "div",
                    props: {
                      style: {
                        position: "relative",
                        width: 332,
                        height: 398,
                        borderRadius: 28,
                        backgroundColor: "#111A2C",
                        border: "1px solid rgba(255, 255, 255, 0.14)",
                        boxShadow: "0 28px 60px rgba(0, 0, 0, 0.55)",
                        paddingTop: 28,
                        paddingBottom: 28,
                        paddingLeft: 28,
                        paddingRight: 28,
                        display: "flex",
                        flexDirection: "column",
                        justifyContent: "space-between",
                        transform: "rotate(3deg)",
                      },
                      children: [
                        {
                          type: "div",
                          props: {
                            style: {
                              display: "flex",
                              justifyContent: "space-between",
                              alignItems: "center",
                            },
                            children: [
                              {
                                type: "div",
                                props: {
                                  style: {
                                    display: "flex",
                                    paddingTop: 6,
                                    paddingBottom: 6,
                                    paddingLeft: 12,
                                    paddingRight: 12,
                                    borderRadius: 999,
                                    backgroundColor: "rgba(245, 158, 11, 0.16)",
                                    color: "#FCD34D",
                                    fontSize: 12,
                                    fontWeight: 700,
                                  },
                                  children: "ACTIVE RECALL",
                                },
                              },
                              {
                                type: "div",
                                props: {
                                  style: { display: "flex", fontSize: 13, color: "#64748B" },
                                  children: "1 / 20",
                                },
                              },
                            ],
                          },
                        },
                        {
                          type: "div",
                          props: {
                            style: {
                              display: "flex",
                              fontFamily: "Plus Jakarta Sans",
                              fontSize: 23,
                              lineHeight: 1.32,
                              color: "#F8FAFC",
                            },
                            children: "Why does SM-2 space out reviews over time?",
                          },
                        },
                        {
                          type: "div",
                          props: {
                            style: { display: "flex", flexDirection: "column" },
                            children: [
                              {
                                type: "div",
                                props: {
                                  style: {
                                    display: "flex",
                                    alignItems: "center",
                                    paddingTop: 11,
                                    paddingBottom: 11,
                                    paddingLeft: 14,
                                    paddingRight: 14,
                                    borderRadius: 12,
                                    backgroundColor: "rgba(16, 185, 129, 0.16)",
                                    border: "1px solid rgba(52, 211, 153, 0.45)",
                                    color: "#6EE7B7",
                                    fontSize: 14,
                                    marginBottom: 10,
                                  },
                                  children: "+ Strengthens long-term retention",
                                },
                              },
                              {
                                type: "div",
                                props: {
                                  style: {
                                    display: "flex",
                                    alignItems: "center",
                                    paddingTop: 11,
                                    paddingBottom: 11,
                                    paddingLeft: 14,
                                    paddingRight: 14,
                                    borderRadius: 12,
                                    backgroundColor: "rgba(255, 255, 255, 0.04)",
                                    border: "1px solid rgba(255, 255, 255, 0.08)",
                                    color: "#94A3B8",
                                    fontSize: 14,
                                  },
                                  children: "Replaces active recall with cramming",
                                },
                              },
                            ],
                          },
                        },
                      ],
                    },
                  },
                ],
              },
            },
          ],
        },
      },
    },
  };

  return renderSatoriToPng(tree);
}

export interface DeckOgInput {
  name: string;
  description?: string | null;
  cardCount: number;
  ownerName: string;
}

export async function renderDeckOgPng(input: DeckOgInput): Promise<Uint8Array> {
  const logoUri = await getLogoDataUri();
  const title = clampText(input.name || "Shared Study Deck", 84);
  const subtitle = clampText(
    input.description?.trim() ||
      "Interactive 3D flashcards, smart multiple-choice quizzes, and SM-2 spaced repetition on CacheDeck.",
    140
  );
  const owner = clampText(input.ownerName || "CacheDeck Learner", 32);
  const count = Math.max(0, Number(input.cardCount) || 0);
  const titleSize = title.length > 54 ? 42 : title.length > 32 ? 50 : 58;

  const metaPill = (text: string) => ({
    type: "div",
    props: {
      style: {
        display: "flex",
        alignItems: "center",
        paddingTop: 9,
        paddingBottom: 9,
        paddingLeft: 16,
        paddingRight: 16,
        borderRadius: 999,
        backgroundColor: "rgba(255, 255, 255, 0.07)",
        border: "1px solid rgba(255, 255, 255, 0.13)",
        color: "#E2E8F0",
        fontSize: 17,
        marginRight: 10,
      },
      children: text,
    },
  });

  const tree = {
    type: "div",
    props: {
      style: {
        width: 1200,
        height: 630,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: "#090E1A",
        backgroundImage:
          "radial-gradient(circle at 14% 16%, rgba(20, 184, 166, 0.24) 0%, transparent 46%), radial-gradient(circle at 88% 82%, rgba(245, 158, 11, 0.24) 0%, transparent 48%)",
        color: "#F8FAFC",
        fontFamily: "Inter",
      },
      children: {
        type: "div",
        props: {
          style: {
            width: 1080,
            height: 522,
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
          },
          children: [
            // Top header bar
            {
              type: "div",
              props: {
                style: {
                  display: "flex",
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                  width: 1080,
                },
                children: [
                  {
                    type: "div",
                    props: {
                      style: { display: "flex", alignItems: "center" },
                      children: [
                        {
                          type: "img",
                          props: {
                            src: logoUri,
                            width: 56,
                            height: 56,
                            style: { borderRadius: 14, marginRight: 16 },
                          },
                        },
                        {
                          type: "div",
                          props: {
                            style: {
                              display: "flex",
                              fontFamily: "Plus Jakarta Sans",
                              fontSize: 30,
                              fontWeight: 700,
                              letterSpacing: -0.4,
                            },
                            children: [
                              { type: "span", props: { style: { color: "#F59E0B" }, children: "Cache" } },
                              { type: "span", props: { style: { color: "#F8FAFC" }, children: "Deck" } },
                            ],
                          },
                        },
                      ],
                    },
                  },
                  {
                    type: "div",
                    props: {
                      style: {
                        display: "flex",
                        alignItems: "center",
                        paddingTop: 9,
                        paddingBottom: 9,
                        paddingLeft: 18,
                        paddingRight: 18,
                        borderRadius: 999,
                        backgroundColor: "rgba(20, 184, 166, 0.16)",
                        border: "1px solid rgba(45, 212, 191, 0.4)",
                        color: "#5EEAD4",
                        fontSize: 15,
                        letterSpacing: 1.4,
                      },
                      children: "SHARED STUDY DECK",
                    },
                  },
                ],
              },
            },

            // Center content + card count stack
            {
              type: "div",
              props: {
                style: {
                  display: "flex",
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                  width: 1080,
                },
                children: [
                  {
                    type: "div",
                    props: {
                      style: {
                        display: "flex",
                        flexDirection: "column",
                        width: 780,
                        paddingRight: 36,
                      },
                      children: [
                        {
                          type: "div",
                          props: {
                            style: {
                              display: "flex",
                              fontFamily: "Plus Jakarta Sans",
                              fontSize: titleSize,
                              fontWeight: 700,
                              lineHeight: 1.12,
                              letterSpacing: -1.2,
                              color: "#FFFFFF",
                            },
                            children: title,
                          },
                        },
                        {
                          type: "div",
                          props: {
                            style: {
                              display: "flex",
                              fontSize: 22,
                              lineHeight: 1.45,
                              color: "#94A3B8",
                              marginTop: 18,
                            },
                            children: subtitle,
                          },
                        },
                      ],
                    },
                  },

                  // Right card stack badge
                  {
                    type: "div",
                    props: {
                      style: {
                        display: "flex",
                        position: "relative",
                        width: 240,
                        height: 250,
                        alignItems: "center",
                        justifyContent: "center",
                      },
                      children: [
                        {
                          type: "div",
                          props: {
                            style: {
                              position: "absolute",
                              width: 210,
                              height: 230,
                              borderRadius: 24,
                              backgroundColor: "rgba(20, 184, 166, 0.16)",
                              border: "1px solid rgba(45, 212, 191, 0.35)",
                              transform: "rotate(-8deg) translate(-12px, -6px)",
                              display: "flex",
                            },
                          },
                        },
                        {
                          type: "div",
                          props: {
                            style: {
                              position: "relative",
                              width: 214,
                              height: 232,
                              borderRadius: 24,
                              backgroundImage: "linear-gradient(145deg, #172236 0%, #0E1525 100%)",
                              border: "1px solid rgba(251, 191, 36, 0.38)",
                              boxShadow: "0 20px 44px rgba(0, 0, 0, 0.5)",
                              display: "flex",
                              flexDirection: "column",
                              alignItems: "center",
                              justifyContent: "center",
                              transform: "rotate(4deg)",
                            },
                            children: [
                              {
                                type: "div",
                                props: {
                                  style: {
                                    display: "flex",
                                    fontFamily: "Plus Jakarta Sans",
                                    fontSize: 72,
                                    fontWeight: 700,
                                    color: "#FBBF24",
                                    lineHeight: 1,
                                  },
                                  children: String(count),
                                },
                              },
                              {
                                type: "div",
                                props: {
                                  style: {
                                    display: "flex",
                                    fontSize: 15,
                                    letterSpacing: 2,
                                    color: "#CBD5E1",
                                    marginTop: 10,
                                  },
                                  children: count === 1 ? "STUDY CARD" : "STUDY CARDS",
                                },
                              },
                            ],
                          },
                        },
                      ],
                    },
                  },
                ],
              },
            },

            // Bottom metadata & CTA bar
            {
              type: "div",
              props: {
                style: {
                  display: "flex",
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                  width: 1080,
                  paddingTop: 22,
                  borderTop: "1px solid rgba(255, 255, 255, 0.1)",
                },
                children: [
                  {
                    type: "div",
                    props: {
                      style: { display: "flex", flexDirection: "row", alignItems: "center" },
                      children: [
                        metaPill(`By ${owner}`),
                        metaPill("Flip & Quiz Modes"),
                        metaPill("SM-2 Spaced Repetition"),
                      ],
                    },
                  },
                  {
                    type: "div",
                    props: {
                      style: {
                        display: "flex",
                        alignItems: "center",
                        paddingTop: 12,
                        paddingBottom: 12,
                        paddingLeft: 22,
                        paddingRight: 22,
                        borderRadius: 14,
                        backgroundImage: "linear-gradient(135deg, #F59E0B 0%, #EA580C 100%)",
                        color: "#FFFFFF",
                        fontFamily: "Plus Jakarta Sans",
                        fontSize: 18,
                        fontWeight: 700,
                      },
                      children: "Study on CacheDeck",
                    },
                  },
                ],
              },
            },
          ],
        },
      },
    },
  };

  return renderSatoriToPng(tree);
}

export function renderSharedDeckMetaHtml(params: {
  origin: string;
  token: string;
  deck?: {
    name: string;
    description?: string | null;
    cardCount: number;
    ownerName: string;
  } | null;
}): string {
  const origin = params.origin.replace(/\/$/, "");
  const safeToken = encodeURIComponent(params.token);
  const pageUrl = `${origin}/shared/${safeToken}`;

  if (!params.deck) {
    const title = "CacheDeck — Shared Study Deck";
    const description =
      "Open this shared flashcard and quiz deck on CacheDeck to study with 3D flip cards and SM-2 spaced repetition.";
    const imageUrl = `${origin}/og-image.png`;
    return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(title)}</title>
  <meta name="description" content="${escapeHtml(description)}" />
  <link rel="canonical" href="${escapeHtml(pageUrl)}" />
  <meta property="og:site_name" content="CacheDeck" />
  <meta property="og:type" content="website" />
  <meta property="og:url" content="${escapeHtml(pageUrl)}" />
  <meta property="og:title" content="${escapeHtml(title)}" />
  <meta property="og:description" content="${escapeHtml(description)}" />
  <meta property="og:image" content="${escapeHtml(imageUrl)}" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${escapeHtml(title)}" />
  <meta name="twitter:description" content="${escapeHtml(description)}" />
  <meta name="twitter:image" content="${escapeHtml(imageUrl)}" />
</head>
<body>
  <p><a href="${escapeHtml(pageUrl)}">Open shared deck on CacheDeck</a></p>
</body>
</html>`;
  }

  const cardLabel = `${params.deck.cardCount} card${params.deck.cardCount === 1 ? "" : "s"}`;
  const title = `${params.deck.name} (${cardLabel}) — CacheDeck`;
  const rawDesc = params.deck.description?.trim()
    ? `${params.deck.description.trim()} · Shared by ${params.deck.ownerName} on CacheDeck (${cardLabel}).`
    : `Study ${cardLabel} shared by ${params.deck.ownerName} on CacheDeck with 3D flashcards, smart multiple-choice quizzes, and SM-2 spaced repetition.`;
  const description = clampText(rawDesc, 200);
  const imageUrl = `${origin}/api/og/deck/${safeToken}.png`;
  const imageAlt = `${params.deck.name} — ${cardLabel} shared by ${params.deck.ownerName} on CacheDeck`;

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(title)}</title>
  <meta name="description" content="${escapeHtml(description)}" />
  <link rel="canonical" href="${escapeHtml(pageUrl)}" />
  <meta property="og:site_name" content="CacheDeck" />
  <meta property="og:locale" content="en_US" />
  <meta property="og:type" content="website" />
  <meta property="og:url" content="${escapeHtml(pageUrl)}" />
  <meta property="og:title" content="${escapeHtml(title)}" />
  <meta property="og:description" content="${escapeHtml(description)}" />
  <meta property="og:image" content="${escapeHtml(imageUrl)}" />
  <meta property="og:image:secure_url" content="${escapeHtml(imageUrl)}" />
  <meta property="og:image:type" content="image/png" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta property="og:image:alt" content="${escapeHtml(imageAlt)}" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${escapeHtml(title)}" />
  <meta name="twitter:description" content="${escapeHtml(description)}" />
  <meta name="twitter:image" content="${escapeHtml(imageUrl)}" />
  <meta name="twitter:image:alt" content="${escapeHtml(imageAlt)}" />
</head>
<body>
  <main>
    <h1>${escapeHtml(params.deck.name)}</h1>
    <p>${escapeHtml(description)}</p>
    <p><a href="${escapeHtml(pageUrl)}">Study this deck on CacheDeck</a></p>
  </main>
</body>
</html>`;
}
