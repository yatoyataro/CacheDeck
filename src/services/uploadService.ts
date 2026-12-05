import { apiFetch } from "@/lib/api";

export type NimModelPreset = "balanced" | "fast" | "deep";
export type DifficultyLevel = "mixed" | "foundational" | "exam";
export type CardStyle = "multiple_choice" | "flashcard" | "mixed";

export interface CardInput {
  question: string;
  answer: string;
  explanation?: string;
  card_type?: "flashcard" | "multiple_choice" | "true_false";
  options?: string[];
  correct_option_index?: number;
  tags?: string[];
}

export interface CreateDeckWithCardsInput {
  name: string;
  description?: string;
  tags?: string[];
  cards: CardInput[];
}

export type CardCountOption = "auto" | number;

export interface AiGenerationOptions {
  preset?: NimModelPreset;
  count?: CardCountOption;
  difficulty?: DifficultyLevel;
  cardStyle?: CardStyle;
}

export async function createDeckWithCards(input: CreateDeckWithCardsInput) {
  return apiFetch<{ deck: any; cardCount: number }>("/api/decks", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function uploadFile(file: File, deckName: string, deckDescription?: string) {
  const formData = new FormData();
  formData.append("file", file);
  formData.append("deckName", deckName.trim());
  if (deckDescription?.trim()) {
    formData.append("deckDescription", deckDescription.trim());
  }

  return apiFetch<{ deck: any; upload: any }>("/api/upload/file", {
    method: "POST",
    body: formData,
  });
}

export async function processUploadWithAI(
  uploadId: string,
  options: AiGenerationOptions = {}
) {
  return apiFetch<{
    success: boolean;
    upload_id: string;
    deck_id: string;
    cards_created: number;
    model_used: string;
    fallback_used?: boolean;
    partial?: boolean;
    cards: any[];
  }>(`/api/upload/${uploadId}/process`, {
    method: "POST",
    body: JSON.stringify(options),
  });
}

export async function processNotesWithAI(
  notes: string,
  deckName: string,
  deckDescription?: string,
  options: AiGenerationOptions = {}
) {
  return apiFetch<{
    success: boolean;
    deck_id: string;
    cards_created: number;
    model_used: string;
    fallback_used?: boolean;
    partial?: boolean;
    cards: any[];
  }>("/api/upload/process-notes", {
    method: "POST",
    body: JSON.stringify({
      notes: notes.trim(),
      deckName: deckName.trim(),
      deckDescription: deckDescription?.trim() || null,
      ...options,
    }),
  });
}
