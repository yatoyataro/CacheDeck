import { QueryClient } from "@tanstack/react-query";

export const SESSION_CACHE_KEY = "cachedeck_query_cache_v1";
const DEFAULT_TTL_MS = 5 * 60_000;

export const queryKeys = {
  profile: (userId?: string | null) => ["profile", userId || "anon"] as const,
  decks: (userId?: string | null) => ["decks", userId || "anon"] as const,
  sharedDecks: (userId?: string | null) => ["shared-decks", userId || "anon"] as const,
  userStats: (userId?: string | null) => ["stats", "user", userId || "anon"] as const,
  deck: (deckId: string) => ["deck", deckId] as const,
  deckCards: (deckId: string) => ["deck-cards", deckId] as const,
  deckStats: (deckId: string) => ["stats", "deck", deckId] as const,
};

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000,
      gcTime: 10 * 60_000,
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});

interface CacheEntry {
  v: unknown;
  t: number;
}

function readStore(): Record<string, CacheEntry> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.sessionStorage.getItem(SESSION_CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export function readSessionCache<T>(key: string, maxAgeMs = DEFAULT_TTL_MS): T | undefined {
  const store = readStore();
  const entry = store[key];
  if (!entry || typeof entry.t !== "number") return undefined;
  if (Date.now() - entry.t > maxAgeMs) return undefined;
  return entry.v as T;
}

export function writeSessionCache(key: string, value: unknown): void {
  if (typeof window === "undefined") return;
  try {
    const store = readStore();
    const now = Date.now();
    // Prune expired entries and cap size at 30 keys
    for (const k of Object.keys(store)) {
      if (!store[k] || now - store[k].t > DEFAULT_TTL_MS) {
        delete store[k];
      }
    }
    const keys = Object.keys(store);
    if (keys.length >= 30) {
      delete store[keys[0]];
    }
    store[key] = { v: value, t: now };
    window.sessionStorage.setItem(SESSION_CACHE_KEY, JSON.stringify(store));
  } catch {
    // Ignore quota / private-mode storage errors
  }
}

export function clearClientCaches(): void {
  queryClient.clear();
  if (typeof window !== "undefined") {
    try {
      window.sessionStorage.removeItem(SESSION_CACHE_KEY);
    } catch {
      // ignore
    }
  }
}
