import { describe, expect, it } from "vitest";
import { createCardSchema, updateCardSchema } from "../server/routes/cards";

describe("card validation schemas", () => {
  it("accepts null or omitted tags on card creation and normalizes to []", () => {
    const withNullTags = createCardSchema.parse({
      question: "what",
      answer: "sad",
      card_type: "multiple_choice",
      options: ["sad", "hello", "maybe", "happy"],
      correct_option_index: 0,
      tags: null,
    });
    expect(withNullTags.tags).toEqual([]);

    const withoutTags = createCardSchema.parse({
      question: "what",
      answer: "sad",
    });
    expect(withoutTags.tags).toEqual([]);
  });

  it("allows partial updates without injecting default card_type or tags", () => {
    const partial = updateCardSchema.parse({
      question: "Updated question",
      tags: null,
    });
    expect(partial.question).toBe("Updated question");
    expect(partial.card_type).toBeUndefined();
    expect(partial.difficulty).toBeUndefined();
    expect(partial.tags).toBeNull();
  });
});
