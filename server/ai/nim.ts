import crypto from "node:crypto";
import OpenAI from "openai";
import type { ChatCompletionCreateParamsNonStreaming } from "openai/resources/chat/completions";
import { z } from "zod";
import { getEnv } from "../env.js";
import { AppError, logInfo, logWarn } from "../logger.js";

export type NimModelPreset = "balanced" | "fast" | "deep";
export type DifficultyLevel = "mixed" | "foundational" | "exam";
export type CardStyle = "multiple_choice" | "flashcard" | "mixed";
export type CardCountTarget = number | "auto";

export const NIM_MODELS: Record<NimModelPreset, string> = {
  fast: "nvidia/nemotron-3.5-lightning-30b-a3b",
  balanced: "z-ai/glm-5.3-flash",
  deep: "nvidia/nemotron-3-ultra-550b-a55b",
};

const FLASHCARDS_JSON_SCHEMA = {
  type: "object",
  properties: {
    flashcards: {
      type: "array",
      items: {
        type: "object",
        properties: {
          question: { type: "string" },
          answer: { type: "string" },
          explanation: { type: "string" },
          type: { type: "string", enum: ["multiple_choice", "flashcard"] },
          options: { type: "array", items: { type: "string" } },
          tags: { type: "array", items: { type: "string" } },
        },
        required: ["question", "answer", "explanation", "type", "options", "tags"],
        additionalProperties: false,
      },
    },
  },
  required: ["flashcards"],
  additionalProperties: false,
} as const;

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

function repairJsonText(text: string): string {
  // Remove trailing commas before } or ] and strip ASCII control chars (except \n, \r, \t)
  return text
    .replace(/,\s*([}\]])/g, "$1")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, " ");
}

/**
 * Scan a potentially truncated or partially malformed JSON string for complete,
 * valid card objects inside the array so one syntax glitch never discards 19 good cards.
 */
export function salvageCardObjects(rawJson: string): z.infer<typeof rawCardSchema>[] {
  const arrStart = rawJson.indexOf("[");
  if (arrStart === -1) return [];

  const salvaged: z.infer<typeof rawCardSchema>[] = [];
  let inString = false;
  let escaped = false;
  let depth = 0;
  let objStart = -1;

  for (let i = arrStart + 1; i < rawJson.length; i++) {
    const ch = rawJson[i];

    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === "\\") {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
      continue;
    }

    if (ch === "{") {
      if (depth === 0) objStart = i;
      depth++;
    } else if (ch === "}") {
      if (depth > 0) {
        depth--;
        if (depth === 0 && objStart !== -1) {
          const slice = rawJson.slice(objStart, i + 1);
          objStart = -1;
          try {
            const candidate = JSON.parse(repairJsonText(slice));
            const parsed = rawCardSchema.safeParse(candidate);
            if (parsed.success) {
              salvaged.push(parsed.data);
            }
          } catch {
            // Skip malformed individual card object and continue scanning
          }
        }
      }
    }
  }

  return salvaged;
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
    } else if (startIdx >= 0) {
      // Truncated output before closing brace/bracket — keep from startIdx for salvage
      cleaned = cleaned.slice(startIdx);
    }
  }

  let list: z.infer<typeof rawCardSchema>[] | null = null;
  let firstParseError: unknown = null;

  try {
    const parsed = JSON.parse(cleaned);
    const validated = rawResponseSchema.parse(parsed);
    list = Array.isArray(validated)
      ? validated
      : "flashcards" in validated
        ? validated.flashcards
        : "cards" in validated
          ? validated.cards
          : [];
  } catch (err) {
    firstParseError = err;
    try {
      const repaired = JSON.parse(repairJsonText(cleaned));
      const validated = rawResponseSchema.parse(repaired);
      list = Array.isArray(validated)
        ? validated
        : "flashcards" in validated
          ? validated.flashcards
          : "cards" in validated
            ? validated.cards
            : [];
    } catch {
      const salvaged = salvageCardObjects(cleaned);
      if (salvaged.length > 0) {
        logWarn("nim.json_salvaged", { salvagedCount: salvaged.length });
        list = salvaged;
      }
    }
  }

  if (!list) {
    throw firstParseError instanceof Error
      ? firstParseError
      : new SyntaxError("Unable to parse JSON card payload");
  }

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
    throw new AppError(
      "AI returned 0 valid study cards. Please try again.",
      502,
      "AI_EMPTY_CARDS",
      "ai_generate",
      true
    );
  }

  return cards;
}

function splitIntoBalancedChunks(
  clean: string,
  chunkCount: number,
  maxChunkChars = 24_000
): string[] {
  if (chunkCount <= 1) {
    return [clean.slice(0, maxChunkChars)];
  }

  const chunks: string[] = [];
  let start = 0;

  for (let i = 1; i < chunkCount; i++) {
    const target = Math.floor((clean.length * i) / chunkCount);
    const searchStart = Math.max(start + 200, target - 800);
    const searchEnd = Math.min(clean.length - 200, target + 800);

    let splitAt = target;
    if (searchEnd > searchStart) {
      const window = clean.slice(searchStart, searchEnd);
      const midInWindow = target - searchStart;
      let relIdx = window.indexOf("\n\n", Math.max(0, midInWindow - 300));
      if (relIdx === -1) relIdx = window.indexOf("\n\n");
      if (relIdx === -1) relIdx = window.indexOf("\n", Math.max(0, midInWindow - 200));
      if (relIdx === -1) relIdx = window.indexOf("\n");
      if (relIdx === -1) relIdx = window.indexOf(" ", Math.max(0, midInWindow - 100));
      if (relIdx !== -1) {
        splitAt = searchStart + relIdx;
      }
    }

    const slice = clean.slice(start, splitAt).trim();
    if (slice) {
      chunks.push(slice.slice(0, maxChunkChars));
    }
    start = splitAt;
  }

  const tail = clean.slice(start).trim();
  if (tail) {
    chunks.push(tail.slice(0, maxChunkChars));
  }

  return chunks.length > 0 ? chunks : [clean.slice(0, maxChunkChars)];
}

/**
 * Split documents into balanced chunks so each NIM call handles at most ~13 cards,
 * keeping 35-card and 50-card generations fast enough for Vercel's 60s limit.
 */
export function splitForGeneration(
  text: string,
  targetCount: CardCountTarget
): string[] {
  const clean = text.trim();
  if (!clean) return [];

  let desiredChunks = 1;
  if (targetCount === "auto") {
    if (clean.length >= 45_000) desiredChunks = 5;
    else if (clean.length >= 20_000) desiredChunks = 4;
    else if (clean.length >= 8_000) desiredChunks = 3;
    else if (clean.length >= 2_500) desiredChunks = 2;
    else desiredChunks = 1;
  } else {
    const chunksByCount = Math.min(5, Math.max(1, Math.ceil(targetCount / 13)));
    const chunksByLength =
      clean.length > 28_000 ? Math.min(5, Math.ceil(clean.length / 24_000)) : 1;
    desiredChunks = Math.max(chunksByCount, chunksByLength);
  }

  const maxChunksByText = Math.max(1, Math.floor(clean.length / 600));
  const finalChunks = Math.min(desiredChunks, maxChunksByText);

  return splitIntoBalancedChunks(clean, finalChunks, 24_000);
}

export function computeAutoChunkCardBounds(chunkLength: number): {
  min: number;
  max: number;
} {
  const max = Math.max(4, Math.min(14, Math.round(chunkLength / 300)));
  const min = Math.max(1, Math.min(3, max));
  return { min, max };
}

export interface GenerateCardsOptions {
  text: string;
  preset?: NimModelPreset;
  targetCount?: CardCountTarget;
  difficulty?: DifficultyLevel;
  cardStyle?: CardStyle;
  requestId?: string;
}

export interface GenerateCardsResult {
  cards: GeneratedCard[];
  modelUsed: string;
  fallbackUsed: boolean;
  partial?: boolean;
}

export function buildModelChain(preset?: NimModelPreset, envDefault?: string): string[] {
  const primary = preset ? NIM_MODELS[preset] : envDefault?.trim() || NIM_MODELS.fast;
  const chain = [primary, NIM_MODELS.fast, NIM_MODELS.deep];
  return Array.from(new Set(chain));
}

export function classifyNimError(err: unknown, preset?: NimModelPreset): AppError {
  if (err instanceof AppError) {
    return err;
  }

  const errObj = err as { name?: string; status?: number; message?: string };
  const name = errObj?.name || "";
  const status = typeof errObj?.status === "number" ? errObj.status : undefined;
  const message = errObj?.message || (err instanceof Error ? err.message : String(err));

  if (
    name === "AbortError" ||
    name === "TimeoutError" ||
    name === "APIConnectionTimeoutError" ||
    /timed?\s*out|aborted|timeout/i.test(message)
  ) {
    return new AppError(
      preset === "fast"
        ? "AI generation timed out before completing. Please retry or try fewer cards."
        : "AI generation timed out before completing. Please retry or use the Fast preset.",
      504,
      "AI_TIMEOUT",
      "ai_generate",
      true
    );
  }

  if (status === 401 || status === 403) {
    return new AppError(
      "NVIDIA NIM API key was rejected. Check NVIDIA_API_KEY in server configuration.",
      502,
      "AI_AUTH_ERROR",
      "ai_generate",
      false
    );
  }

  if (status === 429) {
    return new AppError(
      "NVIDIA NIM rate limit reached. Please wait a moment and retry.",
      429,
      "AI_RATE_LIMIT",
      "ai_generate",
      true
    );
  }

  if (err instanceof SyntaxError || err instanceof z.ZodError || name === "ZodError" || name === "SyntaxError") {
    return new AppError(
      "AI returned an unexpected response format. Please retry.",
      502,
      "AI_PARSE_ERROR",
      "ai_generate",
      true
    );
  }

  return new AppError(
    preset === "fast"
      ? "NVIDIA NIM service error. Please retry in a moment."
      : "NVIDIA NIM service error. Please retry or switch to the Fast preset.",
    502,
    "AI_UPSTREAM_ERROR",
    "ai_generate",
    true
  );
}

type ChunkCountSpec = number | { mode: "auto"; min: number; max: number };

function buildPrompts(
  chunkText: string,
  countSpec: ChunkCountSpec,
  difficulty: DifficultyLevel,
  cardStyle: CardStyle
) {
  const styleInstruction =
    cardStyle === "flashcard"
      ? `Create ONLY "flashcard" items (set "options": []).`
      : cardStyle === "mixed"
        ? `Create a balanced mix of "multiple_choice" (65%) and "flashcard" (35%, with "options": []) items.`
        : `Create ONLY "multiple_choice" items with exactly 4 options where the FIRST option in "options" is ALWAYS the exact correct answer (the server will shuffle them).`;

  const difficultyInstruction =
    difficulty === "foundational"
      ? "Focus on clear core definitions, key terms, and foundational concepts."
      : difficulty === "exam"
        ? "Focus on challenging exam-level scenarios, edge cases, comparisons, and multi-step reasoning."
        : "Blend recall, conceptual understanding, application, and compare/contrast questions (Bloom's taxonomy).";

  const countInstruction =
    typeof countSpec === "number"
      ? `Generate ${countSpec} high-quality study cards strictly grounded in the source material below.`
      : `Analyze the source material below and decide the optimal number of high-quality study cards (between ${countSpec.min} and ${countSpec.max} cards) needed to cover every distinct, testable concept, definition, fact, and relationship in this excerpt. Generate only as many cards as the material genuinely supports—never pad with repetitive or trivial questions, and never invent facts outside the text.`;

  const systemPrompt = `You are an expert instructional designer and educator.
Respond with ONLY valid JSON matching the exact schema below—no markdown fences, no commentary, no extra keys.
Schema:
{
  "flashcards": [
    {
      "question": "Clear, unambiguous question",
      "answer": "Concise, accurate correct answer",
      "explanation": "1 concise sentence explaining why this answer is correct",
      "type": "multiple_choice",
      "options": ["Correct answer", "Plausible distractor 1", "Plausible distractor 2", "Plausible distractor 3"],
      "tags": ["topic1", "topic2"]
    }
  ]
}`;

  const userPrompt = `${countInstruction}

Rules:
1. ${styleInstruction}
2. ${difficultyInstruction}
3. For multiple_choice:
   - Provide 4 distinct, plausible options.
   - Keep all 4 options similar in length, detail, and grammatical form (within ~25% length parity so the correct answer is never obvious).
   - Never use "All of the above" or "None of the above".
   - Place the correct answer FIRST in "options" and also in "answer".
4. Include a concise 1-sentence "explanation" for every card.
5. Add 1-3 short lowercase topic "tags" per card.

Source Material:
${chunkText}`;

  return { systemPrompt, userPrompt };
}

type NimCompletionRequest = ChatCompletionCreateParamsNonStreaming & {
  chat_template_kwargs?: { enable_thinking: boolean };
  response_format?:
    | { type: "json_object" }
    | {
        type: "json_schema";
        json_schema: {
          name: string;
          strict: boolean;
          schema: typeof FLASHCARDS_JSON_SCHEMA;
        };
      };
};

export async function generateCardsWithNim(
  options: GenerateCardsOptions
): Promise<GenerateCardsResult> {
  const env = getEnv();
  if (!env.nvidiaApiKey) {
    throw new AppError(
      "NVIDIA_API_KEY is not configured. Add your NVIDIA NIM key to .env.local (and Vercel Environment Variables) to enable AI generation.",
      500,
      "AI_NOT_CONFIGURED",
      "ai_generate",
      false
    );
  }

  const preset: NimModelPreset = options.preset || "fast";
  const isAuto = options.targetCount === "auto";
  const fixedTarget = isAuto
    ? null
    : Math.max(5, Math.min(60, Number(options.targetCount) || 20));
  const maxTotalCards = fixedTarget ?? 60;
  const difficulty: DifficultyLevel = options.difficulty || "mixed";
  const cardStyle: CardStyle = options.cardStyle || "multiple_choice";
  const requestId = options.requestId;

  const chunks = splitForGeneration(
    options.text,
    isAuto ? "auto" : (fixedTarget as number)
  );
  if (chunks.length === 0) {
    throw new AppError("Source text is empty.", 422, "EMPTY_SOURCE_TEXT", "ai_generate", false);
  }

  const client = new OpenAI({
    baseURL: env.nvidiaBaseUrl,
    apiKey: env.nvidiaApiKey,
    maxRetries: 0,
  });

  const modelsToTry = buildModelChain(preset, env.nvidiaDefaultModel);
  const primaryModel = modelsToTry[0];

  const getChunkCountSpec = (chunk: string, idx: number): { countSpec: ChunkCountSpec; maxCards: number } => {
    if (!isAuto && fixedTarget !== null) {
      const base = Math.floor(fixedTarget / chunks.length);
      const rem = fixedTarget % chunks.length;
      const n = Math.max(1, base + (idx < rem ? 1 : 0));
      return { countSpec: n, maxCards: n };
    }
    const bounds = computeAutoChunkCardBounds(chunk.length);
    return {
      countSpec: { mode: "auto", min: bounds.min, max: bounds.max },
      maxCards: bounds.max,
    };
  };

  const totalBudgetMs = 48_000;
  const deadlineAt = Date.now() + totalBudgetMs;

  const attemptModelCall = async (
    model: string,
    chunkIndex: number,
    systemPrompt: string,
    userPrompt: string,
    attemptTimeoutMs: number,
    temperature: number,
    chunkMaxCards: number
  ): Promise<GeneratedCard[]> => {
    const attemptStart = Date.now();
    const remainingMs = deadlineAt - attemptStart;
    const maxTokens = Math.min(4096, Math.max(1800, chunkMaxCards * 190));
    logInfo("nim.attempt_start", {
      requestId,
      chunkIndex,
      chunksTotal: chunks.length,
      model,
      attemptTimeoutMs,
      remainingMs,
      targetCount: isAuto ? `auto(<= ${chunkMaxCards})` : chunkMaxCards,
      temperature,
    });

    let finishReason: string | null = null;
    let completionTokens: number | null = null;
    let reasoningTokens = 0;
    let contentLen = 0;

    try {
      const isNemotron = model.startsWith("nvidia/nemotron");
      const body: NimCompletionRequest = {
        model,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
        temperature,
        top_p: 0.9,
        max_tokens: maxTokens,
        response_format: isNemotron
          ? {
              type: "json_schema",
              json_schema: {
                name: "flashcards_response",
                strict: true,
                schema: FLASHCARDS_JSON_SCHEMA,
              },
            }
          : { type: "json_object" },
        ...(isNemotron ? { chat_template_kwargs: { enable_thinking: false } } : {}),
      };

      const completion = await client.chat.completions.create(body, {
        signal: AbortSignal.timeout(attemptTimeoutMs),
      });

      const content = completion.choices?.[0]?.message?.content;
      const usage = completion.usage as
        | {
            prompt_tokens?: number;
            completion_tokens?: number;
            completion_tokens_details?: { reasoning_tokens?: number };
          }
        | undefined;

      finishReason = completion.choices?.[0]?.finish_reason ?? null;
      completionTokens = usage?.completion_tokens ?? null;
      reasoningTokens = usage?.completion_tokens_details?.reasoning_tokens ?? 0;
      contentLen = content?.length ?? 0;

      if (!content) {
        throw new AppError(
          `Empty response from ${model}`,
          502,
          "AI_EMPTY_RESPONSE",
          "ai_generate",
          true
        );
      }

      const chunkCards = parseAndValidateCards(content);
      logInfo("nim.attempt_ok", {
        requestId,
        chunkIndex,
        model,
        latencyMs: Date.now() - attemptStart,
        promptTokens: usage?.prompt_tokens ?? null,
        completionTokens,
        reasoningTokens,
        finishReason,
        cardsCount: chunkCards.length,
      });

      return chunkCards;
    } catch (err) {
      const classified = classifyNimError(err, preset);
      logWarn("nim.attempt_failed", {
        requestId,
        chunkIndex,
        model,
        latencyMs: Date.now() - attemptStart,
        status: classified.status,
        code: classified.code,
        finishReason,
        completionTokens,
        reasoningTokens,
        contentLen,
        reason: err instanceof Error ? err.message : String(err),
      });
      throw classified;
    }
  };

  const processChunk = async (
    chunk: string,
    chunkIndex: number
  ): Promise<{ cards: GeneratedCard[]; modelUsed: string }> => {
    const { countSpec, maxCards } = getChunkCountSpec(chunk, chunkIndex);
    const { systemPrompt, userPrompt } = buildPrompts(
      chunk,
      countSpec,
      difficulty,
      cardStyle
    );

    let lastError: unknown;

    for (let idx = 0; idx < modelsToTry.length; idx++) {
      const model = modelsToTry[idx];
      const remainingMs = deadlineAt - Date.now();
      if (remainingMs < 4_000) {
        lastError = classifyNimError(new Error("Request timed out"), preset);
        break;
      }

      // Avoid starting slow 550B Nemotron Ultra when insufficient budget remains
      if (model === NIM_MODELS.deep && idx > 0 && remainingMs < 22_000) {
        logWarn("nim.skip_slow_fallback", {
          requestId,
          chunkIndex,
          model,
          remainingMs,
        });
        continue;
      }

      const attemptTimeoutMs =
        model === NIM_MODELS.fast
          ? preset === "fast"
            ? Math.min(42_000, Math.max(8_000, remainingMs - 1_000))
            : Math.min(35_000, Math.max(8_000, remainingMs - 1_000))
          : idx === modelsToTry.length - 1
            ? Math.max(8_000, remainingMs - 1_000)
            : Math.min(22_000, Math.floor(remainingMs * 0.52));

      try {
        const cards = await attemptModelCall(
          model,
          chunkIndex,
          systemPrompt,
          userPrompt,
          attemptTimeoutMs,
          0.35,
          maxCards
        );
        return { cards, modelUsed: model };
      } catch (err) {
        const classified = classifyNimError(err, preset);
        lastError = classified;
        if (classified.code === "AI_AUTH_ERROR") {
          throw classified;
        }

        // If Fast preset hit a rare JSON parse error with >=14s left, retry Lightning once at low temp
        const retryRemaining = deadlineAt - Date.now();
        if (
          model === NIM_MODELS.fast &&
          classified.code === "AI_PARSE_ERROR" &&
          retryRemaining >= 14_000
        ) {
          try {
            const retryCards = await attemptModelCall(
              model,
              chunkIndex,
              systemPrompt,
              userPrompt,
              Math.max(8_000, retryRemaining - 1_000),
              0.15,
              maxCards
            );
            return { cards: retryCards, modelUsed: model };
          } catch (retryErr) {
            lastError = classifyNimError(retryErr, preset);
          }
        }
      }
    }

    throw classifyNimError(lastError, preset);
  };

  const settled = await Promise.allSettled(
    chunks.map((chunk, idx) => processChunk(chunk, idx))
  );

  const chunkResults: Array<{ cards: GeneratedCard[]; modelUsed: string }> = [];
  const rejectedErrors: AppError[] = [];

  for (const outcome of settled) {
    if (outcome.status === "fulfilled") {
      chunkResults.push(outcome.value);
    } else {
      const classified = classifyNimError(outcome.reason, preset);
      if (classified.code === "AI_AUTH_ERROR") {
        throw classified;
      }
      rejectedErrors.push(classified);
    }
  }

  if (chunkResults.length === 0) {
    throw rejectedErrors[0] || classifyNimError(new Error("AI generation failed"), preset);
  }

  const allCards = chunkResults.flatMap((r) => r.cards);
  const modelUsed = chunkResults[0]?.modelUsed || primaryModel;
  const fallbackUsed = chunkResults.some((r) => r.modelUsed !== primaryModel);
  const partial = rejectedErrors.length > 0;

  // Deduplicate across chunks and cap at maxTotalCards
  const deduped: GeneratedCard[] = [];
  const seen = new Set<string>();
  for (const card of allCards) {
    const key = card.question.toLowerCase().replace(/\s+/g, " ");
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(card);
    if (deduped.length >= maxTotalCards) break;
  }

  if (partial) {
    logWarn("nim.partial_chunks_failed", {
      requestId,
      chunksSucceeded: chunkResults.length,
      chunksFailed: rejectedErrors.length,
      cardsCollected: deduped.length,
    });
  }

  return {
    cards: deduped,
    modelUsed,
    fallbackUsed,
    partial,
  };
}
