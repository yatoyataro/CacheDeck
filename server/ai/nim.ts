import crypto from "node:crypto";
import OpenAI from "openai";
import { z } from "zod";
import { getEnv } from "../env.js";
import { chunkDocumentText } from "./extractText.js";

export type NimModelPreset = "balanced" | "fast" | "deep";
export type DifficultyLevel = "mixed" | "foundational" | "exam";
export type CardStyle = "multiple_choice" | "flashcard" | "mixed";

export const NIM_MODELS: Record<NimModelPreset, string> = {
  balanced: "z-ai/glm-5.3-flash",
  fast: "nvidia/nemotron-3.5-lightning-30b-a3b",
  deep: "nvidia/nemotron-3-ultra-550b-a55b",
};

export interface GeneratedCard {
  question: string;
  answer: string;
  explanation: string;
  card_type: "multiple_choice" | "flashcard";
  options: string[] | null;
  correct_option_index: number | null;
  tags: string[];
}

const rawCardSchema = z.object({
  question: z.string().min(3),
  answer: z.string().min(1),
  explanation: z.string().optional().default(""),
  type: z.enum(["multiple_choice", "flashcard"]).optional().default("multiple_choice"),
  options: z.array(z.string()).nullable().optional(),
  tags: z.array(z.string()).optional().default([]),
});

const rawResponseSchema = z.union([
  z.object({
    flashcards: z.array(rawCardSchema),
  }),
  z.object({
    cards: z.array(rawCardSchema),
  }),
  z.array(rawCardSchema),
]);

function shuffleWithCrypto<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Strip <think>...</think> reasoning traces, markdown fences, and parse/validate
 * generated cards. Shuffles MCQ options server-side and computes exact correct_option_index.
 */
export function parseAndValidateCards(rawText: string): GeneratedCard[] {
  // 1. Strip reasoning blocks from thinking models
  let cleaned = rawText.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();

  // 2. Strip markdown code fences if present
  const fenceMatch = cleaned.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  if (fenceMatch) {
    cleaned = fenceMatch[1].trim();
  }

  // 3. Extract outermost JSON object or array if surrounded by prose
  const firstBrace = cleaned.indexOf("{");
  const firstBracket = cleaned.indexOf("[");
  if (firstBrace !== -1 || firstBracket !== -1) {
    const startIsObj =
      firstBrace !== -1 && (firstBracket === -1 || firstBrace < firstBracket);
    const startIdx = startIsObj ? firstBrace : firstBracket;
    const endIdx = startIsObj ? cleaned.lastIndexOf("}") : cleaned.lastIndexOf("]");
    if (endIdx > startIdx) {
      cleaned = cleaned.slice(startIdx, endIdx + 1);
    }
  }

  const parsed = JSON.parse(cleaned);
  const validated = rawResponseSchema.parse(parsed);
  const list = Array.isArray(validated)
    ? validated
    : "flashcards" in validated
      ? validated.flashcards
      : "cards" in validated
        ? validated.cards
        : [];

  const seenQuestions = new Set<string>();
  const cards: GeneratedCard[] = [];

  for (const item of list) {
    const question = item.question.trim();
    const answer = item.answer.trim();
    const normQ = question.toLowerCase().replace(/\s+/g, " ");
    if (seenQuestions.has(normQ)) continue;
    seenQuestions.add(normQ);

    const tags = (item.tags || [])
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean)
      .slice(0, 3);

    const explanation = (item.explanation || "").trim();

    if (item.type === "multiple_choice" && Array.isArray(item.options) && item.options.length >= 2) {
      // Deduplicate options while keeping the first option (or exact answer match) as correct
      const uniqueOptions: string[] = [];
      const seenOpts = new Set<string>();
      for (const opt of item.options) {
        const trimmed = opt.trim();
        if (!trimmed) continue;
        const key = trimmed.toLowerCase();
        if (!seenOpts.has(key)) {
          seenOpts.add(key);
          uniqueOptions.push(trimmed);
        }
      }

      if (uniqueOptions.length >= 2) {
        const correctText =
          uniqueOptions.find((o) => o.toLowerCase() === answer.toLowerCase()) || uniqueOptions[0];
        const shuffled = shuffleWithCrypto(uniqueOptions.slice(0, 4));
        const correctIndex = shuffled.findIndex((o) => o === correctText);

        cards.push({
          question,
          answer: correctText,
          explanation,
          card_type: "multiple_choice",
          options: shuffled,
          correct_option_index: correctIndex >= 0 ? correctIndex : 0,
          tags,
        });
        continue;
      }
    }

    cards.push({
      question,
      answer,
      explanation,
      card_type: "flashcard",
      options: null,
      correct_option_index: null,
      tags,
    });
  }

  if (cards.length === 0) {
    throw new Error("AI returned 0 valid study cards. Please try again.");
  }

  return cards;
}

export interface GenerateCardsOptions {
  text: string;
  preset?: NimModelPreset;
  targetCount?: number;
  difficulty?: DifficultyLevel;
  cardStyle?: CardStyle;
}

export interface GenerateCardsResult {
  cards: GeneratedCard[];
  modelUsed: string;
}

function buildModelChain(preset: NimModelPreset, envDefault: string): string[] {
  const primary = preset === "balanced" && envDefault ? envDefault : NIM_MODELS[preset];
  const all = [primary, NIM_MODELS.balanced, NIM_MODELS.fast, NIM_MODELS.deep];
  return Array.from(new Set(all));
}

function buildPrompts(
  chunkText: string,
  count: number,
  difficulty: DifficultyLevel,
  cardStyle: CardStyle
) {
  const styleInstruction =
    cardStyle === "flashcard"
      ? `Create ONLY "flashcard" items (omit "options" or set "options": null).`
      : cardStyle === "mixed"
        ? `Create a balanced mix of "multiple_choice" (65%) and "flashcard" (35%) items.`
        : `Create ONLY "multiple_choice" items with exactly 4 options where the FIRST option in "options" is ALWAYS the exact correct answer (the server will shuffle them).`;

  const difficultyInstruction =
    difficulty === "foundational"
      ? "Focus on clear core definitions, key terms, and foundational concepts."
      : difficulty === "exam"
        ? "Focus on challenging exam-level scenarios, edge cases, comparisons, and multi-step reasoning."
        : "Blend recall, conceptual understanding, application, and compare/contrast questions (Bloom's taxonomy).";

  const systemPrompt = `You are an expert instructional designer and educator.
Respond with ONLY valid JSON matching the exact schema below—no markdown fences, no commentary, no extra keys.
Schema:
{
  "flashcards": [
    {
      "question": "Clear, unambiguous question",
      "answer": "Concise, accurate correct answer",
      "explanation": "1-2 sentence explanation of why this answer is correct",
      "type": "multiple_choice",
      "options": ["Correct answer", "Plausible distractor 1", "Plausible distractor 2", "Plausible distractor 3"],
      "tags": ["topic1", "topic2"]
    }
  ]
}`;

  const userPrompt = `Generate ${count} high-quality study cards strictly grounded in the source material below.

Rules:
1. ${styleInstruction}
2. ${difficultyInstruction}
3. For multiple_choice:
   - Provide 4 distinct, plausible options.
   - Keep all 4 options similar in length, detail, and grammatical form (within ~25% length parity so the correct answer is never obvious).
   - Never use "All of the above" or "None of the above".
   - Place the correct answer FIRST in "options" and also in "answer".
4. Include a helpful 1-2 sentence "explanation" for every card.
5. Add 1-3 short lowercase topic "tags" per card.

Source Material:
${chunkText}`;

  return { systemPrompt, userPrompt };
}

export async function generateCardsWithNim(
  options: GenerateCardsOptions
): Promise<GenerateCardsResult> {
  const env = getEnv();
  if (!env.nvidiaApiKey) {
    throw new Error(
      "NVIDIA_API_KEY is not configured. Add your NVIDIA NIM key to .env.local (and Vercel Environment Variables) to enable AI generation."
    );
  }

  const preset: NimModelPreset = options.preset || "balanced";
  const targetCount = Math.max(5, Math.min(60, options.targetCount || 20));
  const difficulty: DifficultyLevel = options.difficulty || "mixed";
  const cardStyle: CardStyle = options.cardStyle || "multiple_choice";

  const chunks = chunkDocumentText(options.text, 22000, 4);
  if (chunks.length === 0) {
    throw new Error("Source text is empty.");
  }

  const client = new OpenAI({
    baseURL: env.nvidiaBaseUrl,
    apiKey: env.nvidiaApiKey,
    timeout: 55_000,
  });

  const modelsToTry = buildModelChain(preset, env.nvidiaDefaultModel);
  const perChunkCount = Math.max(5, Math.ceil(targetCount / chunks.length));

  const allCards: GeneratedCard[] = [];
  let modelUsed = modelsToTry[0];

  for (const chunk of chunks) {
    const { systemPrompt, userPrompt } = buildPrompts(
      chunk,
      perChunkCount,
      difficulty,
      cardStyle
    );

    let chunkCards: GeneratedCard[] | null = null;
    let lastError: unknown;

    for (const model of modelsToTry) {
      try {
        const completion = await client.chat.completions.create({
          model,
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userPrompt },
          ],
          temperature: 0.35,
          top_p: 0.9,
          max_tokens: 4096,
        });

        const content = completion.choices?.[0]?.message?.content;
        if (!content) {
          throw new Error(`Empty response from ${model}`);
        }

        chunkCards = parseAndValidateCards(content);
        modelUsed = model;
        break;
      } catch (err) {
        lastError = err;
        console.warn(`NIM model ${model} failed, trying next fallback:`, err instanceof Error ? err.message : err);
      }
    }

    if (!chunkCards) {
      throw lastError instanceof Error
        ? lastError
        : new Error("All NVIDIA NIM models failed to generate cards.");
    }

    allCards.push(...chunkCards);
  }

  // Deduplicate across chunks and cap at targetCount
  const deduped: GeneratedCard[] = [];
  const seen = new Set<string>();
  for (const card of allCards) {
    const key = card.question.toLowerCase().replace(/\s+/g, " ");
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(card);
    if (deduped.length >= targetCount) break;
  }

  return {
    cards: deduped,
    modelUsed,
  };
}
