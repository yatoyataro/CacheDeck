import { apiFetch } from "@/lib/api";
import type { Card } from "./deckService";

export interface CardUpdate {
  question?: string;
  answer?: string;
  explanation?: string | null;
  card_type?: "flashcard" | "multiple_choice" | "true_false";
  options?: string[] | null;
  correct_option_index?: number | null;
  tags?: string[] | null;
  position?: number;
  difficulty?: number;
}

export async function updateCard(cardId: string, updates: CardUpdate): Promise<Card> {
  const res = await apiFetch<{ card: Card }>(`/api/cards/${cardId}`, {
    method: "PATCH",
    body: JSON.stringify(updates),
  });
  return res.card;
}

export async function deleteCard(cardId: string): Promise<void> {
  await apiFetch(`/api/cards/${cardId}`, { method: "DELETE" });
}

export async function createCard(
  deckId: string,
  cardData: {
    question: string;
    answer: string;
    explanation?: string | null;
    card_type?: "flashcard" | "multiple_choice" | "true_false";
    options?: string[] | null;
    correct_option_index?: number | null;
    tags?: string[] | null;
    position?: number;
    difficulty?: number;
  }
): Promise<Card> {
  const res = await apiFetch<{ card: Card }>(`/api/decks/${deckId}/cards`, {
    method: "POST",
    body: JSON.stringify(cardData),
  });
  return res.card;
}

export async function reorderCards(
  deckId: string,
  cardOrders: { cardId: string; position: number }[]
): Promise<void> {
  await apiFetch(`/api/decks/${deckId}/cards/reorder`, {
    method: "PUT",
    body: JSON.stringify({ cardOrders }),
  });
}
