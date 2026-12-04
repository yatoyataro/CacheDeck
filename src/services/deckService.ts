import { apiFetch } from "@/lib/api";

export interface Deck {
  id: string;
  user_id: string;
  name: string;
  description: string | null;
  tags: string[] | null;
  card_count: number;
  last_studied_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface DeckWithCardCount extends Deck {
  studied_count?: number;
  mastered_count?: number;
  due_count?: number;
}

export interface Card {
  id: string;
  deck_id: string;
  question: string;
  answer: string;
  explanation?: string | null;
  card_type: "flashcard" | "multiple_choice" | "true_false";
  options: string[] | null;
  correct_option_index: number | null;
  tags: string[] | null;
  position: number;
  difficulty: number;
  created_at: string;
  user_attempts?: number;
  user_correct?: number;
  user_flagged?: boolean;
  next_review_at?: string | null;
  interval_days?: number | null;
  ease_factor?: number | null;
}

export async function getUserDecks(search?: string, tag?: string): Promise<DeckWithCardCount[]> {
  const params = new URLSearchParams();
  if (search?.trim()) params.set("q", search.trim());
  if (tag?.trim()) params.set("tag", tag.trim());
  const qs = params.toString() ? `?${params.toString()}` : "";
  const res = await apiFetch<{ decks: DeckWithCardCount[] }>(`/api/decks${qs}`);
  return res.decks || [];
}

export async function createDeck(
  name: string,
  description?: string,
  tags: string[] = []
): Promise<Deck> {
  const res = await apiFetch<{ deck: Deck }>("/api/decks", {
    method: "POST",
    body: JSON.stringify({ name, description, tags }),
  });
  return res.deck;
}

export async function getDeck(deckId: string): Promise<(Deck & { isOwner?: boolean }) | null> {
  try {
    const res = await apiFetch<{ deck: Deck; isOwner: boolean }>(`/api/decks/${deckId}`);
    return { ...res.deck, isOwner: res.isOwner };
  } catch (err: any) {
    if (err?.status === 404) return null;
    throw err;
  }
}

export async function updateDeck(
  deckId: string,
  updates: { name?: string; description?: string | null; tags?: string[] }
): Promise<Deck> {
  const res = await apiFetch<{ deck: Deck }>(`/api/decks/${deckId}`, {
    method: "PATCH",
    body: JSON.stringify(updates),
  });
  return res.deck;
}

export async function deleteDeck(deckId: string): Promise<void> {
  await apiFetch(`/api/decks/${deckId}`, { method: "DELETE" });
}

export async function duplicateDeck(deckId: string): Promise<Deck> {
  const res = await apiFetch<{ deck: Deck }>(`/api/decks/${deckId}/duplicate`, {
    method: "POST",
  });
  return res.deck;
}

export async function exportDeck(deckId: string, format: "json" | "csv" = "json"): Promise<Blob> {
  if (format === "csv") {
    const { getAuthToken } = await import("@/lib/auth");
    const token = await getAuthToken();
    const res = await fetch(`/api/decks/${deckId}/export?format=csv`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      credentials: "include",
    });
    if (!res.ok) throw new Error("Failed to export CSV");
    return res.blob();
  }
  const data = await apiFetch(`/api/decks/${deckId}/export?format=json`);
  return new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
}

export async function importDeck(input: {
  name: string;
  description?: string;
  format: "json" | "csv" | "tsv";
  content: string;
}): Promise<{ deck: Deck; cardsImported: number }> {
  return apiFetch("/api/decks/import", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function getDeckCards(deckId: string): Promise<Card[]> {
  const res = await apiFetch<{ cards: Card[] }>(`/api/decks/${deckId}/cards`);
  return res.cards || [];
}
