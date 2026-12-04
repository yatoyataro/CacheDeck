import { describe, expect, it } from "vitest";
import { parseAndValidateCards } from "../server/ai/nim";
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

  it("cleans hyphenated line breaks and repeated headers", () => {
    const repeated = Array.from({ length: 6 }, (_, i) => `CS101 Lecture Notes\nPage ${i + 1}\nSome real algo-\nrithm content here.`).join("\n");
    const cleaned = cleanExtractedText(repeated);
    expect(cleaned).not.toContain("CS101 Lecture Notes");
    expect(cleaned).not.toContain("Page 1");
    expect(cleaned).toContain("algorithm");
  });

  it("chunks long documents into bounded section-aware chunks", () => {
    const longText = Array.from({ length: 10 }, (_, i) => `## Section ${i}\n${"Word ".repeat(1200)}`).join("\n\n");
    const chunks = chunkDocumentText(longText, 12000, 4);
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.length).toBeLessThanOrEqual(4);
  });
});
