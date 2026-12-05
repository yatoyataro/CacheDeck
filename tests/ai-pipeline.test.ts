import { describe, expect, it } from "vitest";
import {
  buildModelChain,
  classifyNimError,
  computeAutoChunkCardBounds,
  NIM_MODELS,
  parseAndValidateCards,
  salvageCardObjects,
  splitForGeneration,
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

  it("repairs trailing commas and salvages valid cards from truncated or partially broken JSON", () => {
    const withTrailingComma = `{
      "flashcards": [
        {
          "question": "What does fork() return to the parent process?",
          "answer": "The child's PID",
          "explanation": "fork() returns 0 to the child and the child PID to the parent.",
          "type": "multiple_choice",
          "options": ["The child's PID", "0", "-1", "The parent's PID"],
          "tags": ["os"],
        },
      ]
    }`;
    const repairedCards = parseAndValidateCards(withTrailingComma);
    expect(repairedCards).toHaveLength(1);
    expect(repairedCards[0].answer).toBe("The child's PID");

    const truncatedWithBraces = `{
      "flashcards": [
        {
          "question": "What does C block { return 0; } represent in main()?",
          "answer": "Normal process termination",
          "explanation": "Returning 0 signals success to the parent.",
          "type": "multiple_choice",
          "options": ["Normal process termination", "Segmentation fault", "Page fault", "Deadlock"],
          "tags": ["c", "os"]
        },
        {
          "question": "What is Belady's anomaly?",
          "answer": "More frames causing more page faults in FIFO",
          "explanation": "FIFO is not a stack algorithm.",
          "type": "multiple_choice",
          "options": ["More frames causing more page faults in FIFO", "Thrashing", "Starvation", "Internal fragmentation"],
          "tags": ["memory"]
        },
        {
          "question": "Incomplete third card cut off mid-generation",
          "answer": "Truncated`;

    expect(salvageCardObjects(truncatedWithBraces)).toHaveLength(2);
    const salvagedCards = parseAndValidateCards(truncatedWithBraces);
    expect(salvagedCards).toHaveLength(2);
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

  it("keeps <=15 card docs in 1 chunk and splits >=16 card docs into 2 balanced halves", () => {
    const mediumText = Array.from({ length: 10 }, (_, i) => `Section ${i}: ${"Word ".repeat(400)}`).join("\n\n");
    expect(splitForGeneration(mediumText, 10)).toHaveLength(1);
    const splitLargeCount = splitForGeneration(mediumText, 20);
    expect(splitLargeCount).toHaveLength(2);
    expect(splitLargeCount[0].length).toBeGreaterThan(500);
    expect(splitLargeCount[1].length).toBeGreaterThan(500);

    const longText = Array.from(
      { length: 10 },
      (_, i) => `## Section ${i}\n${"Word ".repeat(2500)}`
    ).join("\n\n");
    const chunks = chunkDocumentText(longText, 45_000, 2);
    expect(chunks.length).toBe(2);

    // Larger card counts fan out into <=13 cards per chunk (35 -> 3, 50 -> 4)
    expect(splitForGeneration(mediumText, 35)).toHaveLength(3);
    expect(splitForGeneration(mediumText, 50)).toHaveLength(4);

    // Auto mode scales chunk count with document length (1..5 chunks)
    expect(splitForGeneration("Short note ".repeat(40), "auto")).toHaveLength(1);
    expect(splitForGeneration("Medium note ".repeat(350), "auto")).toHaveLength(2);
    expect(splitForGeneration(mediumText, "auto")).toHaveLength(4);
    expect(splitForGeneration(longText, "auto")).toHaveLength(5);

    // Auto card bounds scale sensibly and cap at 14 per chunk
    expect(computeAutoChunkCardBounds(900)).toEqual({ min: 3, max: 4 });
    expect(computeAutoChunkCardBounds(3_000)).toEqual({ min: 3, max: 10 });
    expect(computeAutoChunkCardBounds(24_000)).toEqual({ min: 3, max: 14 });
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

  it("classifies timeout, auth, and rate limit NIM errors with preset-aware advice", () => {
    const timeoutFast = classifyNimError(
      Object.assign(new Error("Request timed out"), { name: "AbortError" }),
      "fast"
    );
    expect(timeoutFast.status).toBe(504);
    expect(timeoutFast.code).toBe("AI_TIMEOUT");
    expect(timeoutFast.message).toContain("fewer cards");
    expect(timeoutFast.message).not.toContain("use the Fast preset");

    const timeoutBalanced = classifyNimError(
      Object.assign(new Error("Request timed out"), { name: "AbortError" }),
      "balanced"
    );
    expect(timeoutBalanced.message).toContain("Fast preset");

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
