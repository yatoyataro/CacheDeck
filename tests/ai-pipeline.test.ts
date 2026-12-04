import { describe, expect, it } from "vitest";
import {
  buildModelChain,
  classifyNimError,
  NIM_MODELS,
  parseAndValidateCards,
} from "../server/ai/nim";
import { cleanExtractedText, chunkDocumentText } from "../server/ai/extractText";

describe("AI pipeline", () => {
  it("strips <think> tags, markdown fences, deduplicates, and shuffles MCQ with accurate correct_option_index", () => {
    const raw = `<think>Let me craft good questions...</think>
\`\`\`json
{
  "flashcards": [
    {
      "question": "What is the time complexity of binary search?",
      "answer": "O(log n)",
      "explanation": "Binary search halves the search interval on each comparison.",
      "type": "multiple_choice",
      "options": ["O(log n)", "O(n)", "O(n^2)", "O(1)"],
      "tags": ["Algorithms", "Search"]
    },
    {
      "question": "What is the time complexity of binary search?",
      "answer": "O(log n)",
      "type": "multiple_choice",
      "options": ["O(log n)", "O(n)", "O(n^2)", "O(1)"]
    }
  ]
}
\`\`\``;

    const cards = parseAndValidateCards(raw);
    expect(cards).toHaveLength(1);
    expect(cards[0].card_type).toBe("multiple_choice");
    expect(cards[0].options).toHaveLength(4);
    expect(cards[0].correct_option_index).not.toBeNull();
    expect(cards[0].options![cards[0].correct_option_index!]).toBe("O(log n)");
    expect(cards[0].tags).toEqual(["algorithms", "search"]);
  });

  it("throws on malformed or empty card payloads", () => {
    expect(() => parseAndValidateCards("not json at all")).toThrow();
    expect(() => parseAndValidateCards(JSON.stringify({ flashcards: [] }))).toThrow(
      /0 valid study cards/i
    );
  });

  it("cleans hyphenated line breaks and repeated headers", () => {
    const repeated = Array.from(
      { length: 6 },
      (_, i) => `CS101 Lecture Notes\nPage ${i + 1}\nSome real algo-\nrithm content here.`
    ).join("\n");
    const cleaned = cleanExtractedText(repeated);
    expect(cleaned).not.toContain("CS101 Lecture Notes");
    expect(cleaned).not.toContain("Page 1");
    expect(cleaned).toContain("algorithm");
  });

  it("keeps up to 45,000 chars in a single pass and caps chunks at 2", () => {
    const mediumText = "Word ".repeat(8000); // ~40,000 chars
    expect(chunkDocumentText(mediumText, 45_000, 2)).toHaveLength(1);

    const longText = Array.from(
      { length: 10 },
      (_, i) => `## Section ${i}\n${"Word ".repeat(2500)}`
    ).join("\n\n");
    const chunks = chunkDocumentText(longText, 45_000, 2);
    expect(chunks.length).toBe(2);
  });

  it("builds model chains with Nemotron Lightning as primary or immediate fallback", () => {
    expect(buildModelChain("fast")).toEqual([NIM_MODELS.fast, NIM_MODELS.deep]);
    expect(buildModelChain("balanced")).toEqual([
      NIM_MODELS.balanced,
      NIM_MODELS.fast,
      NIM_MODELS.deep,
    ]);
    expect(buildModelChain("deep")).toEqual([NIM_MODELS.deep, NIM_MODELS.fast]);
  });

  it("classifies timeout, auth, and rate limit NIM errors cleanly", () => {
    const timeoutErr = classifyNimError(Object.assign(new Error("Request timed out"), { name: "AbortError" }));
    expect(timeoutErr.status).toBe(504);
    expect(timeoutErr.code).toBe("AI_TIMEOUT");
    expect(timeoutErr.retryable).toBe(true);

    const authErr = classifyNimError(Object.assign(new Error("Unauthorized"), { status: 401 }));
    expect(authErr.status).toBe(502);
    expect(authErr.code).toBe("AI_AUTH_ERROR");
    expect(authErr.retryable).toBe(false);

    const rateErr = classifyNimError(Object.assign(new Error("Too many requests"), { status: 429 }));
    expect(rateErr.status).toBe(429);
    expect(rateErr.code).toBe("AI_RATE_LIMIT");
    expect(rateErr.retryable).toBe(true);
  });
});
