import { apiFetch } from "@/lib/api";

export interface DeckShare {
  id: string;
  deck_id: string;
  owner_id: string;
  share_token: string;
  is_public: boolean;
  created_at: string;
  expires_at: string | null;
  view_count: number;
}

export interface SharedDeck {
  access_id: string;
  user_id: string;
  accessed_at: string;
  last_studied_at: string | null;
  deck_id: string;
  deck_name: string;
  deck_description: string | null;
  card_count: number;
  deck_created_at: string;
  deck_updated_at: string;
  owner_id: string;
  share_token: string;
  shared_at: string;
  owner_name: string;
}

export async function createShareLink(
  deckId: string,
  expiresInDays?: number
): Promise<{ share_token: string; share_url: string }> {
  const res = await apiFetch<{ share_token: string }>("/api/shares", {
    method: "POST",
    body: JSON.stringify({ deckId, expiresInDays }),
  });
  return {
    share_token: res.share_token,
    share_url: `${window.location.origin}/shared/${res.share_token}`,
  };
}

export async function getShareLink(deckId: string): Promise<string | null> {
  const res = await apiFetch<{ share_token: string | null }>(`/api/shares/deck/${deckId}`);
  return res.share_token ? `${window.location.origin}/shared/${res.share_token}` : null;
}

export async function deactivateShareLink(deckId: string): Promise<void> {
  await apiFetch(`/api/shares/deck/${deckId}`, { method: "DELETE" });
}

export async function getShareByToken(token: string): Promise<{
  share: DeckShare;
  deck: {
    id: string;
    name: string;
    description: string | null;
    card_count: number;
    owner_name: string;
  };
} | null> {
  try {
    return await apiFetch(`/api/shares/public/${encodeURIComponent(token)}`);
  } catch (err: any) {
    if (err?.status === 404) return null;
    throw err;
  }
}

export async function addSharedDeck(shareToken: string) {
  return apiFetch(`/api/shares/public/${encodeURIComponent(shareToken)}/add`, {
    method: "POST",
  });
}

export async function getSharedDecks(): Promise<SharedDeck[]> {
  const res = await apiFetch<{ sharedDecks: SharedDeck[] }>("/api/shares/mine");
  return res.sharedDecks || [];
}

export async function removeSharedDeck(deckId: string): Promise<void> {
  await apiFetch(`/api/shares/mine/${deckId}`, { method: "DELETE" });
}
