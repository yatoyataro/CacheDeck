import { apiFetch } from "@/lib/api";

export interface DeckStatistics {
  deck: {
    id: string;
    name: string;
    card_count: number;
  };
  statistics: {
    total_cards: number;
    cards_studied: number;
    cards_unstudied: number;
    flagged_count: number;
    due_count: number;
    total_attempts: number;
    total_correct: number;
    accuracy_percentage: number;
    session_count: number;
    last_studied_at: string | null;
    completion_percentage: number;
  };
  flagged_cards: Array<{
    card_id: string;
    question: string;
    attempts: number;
    correct: number;
    accuracy: number;
    last_reviewed: string | null;
  }>;
  recent_sessions: Array<{
    id: string;
    mode: string;
    started_at: string;
    completed_at: string | null;
    cards_studied: number;
    cards_correct: number;
    accuracy: number;
    duration_minutes: number | null;
  }>;
}

export interface CardStats {
  card_id: string;
  attempts: number;
  correct: number;
  accuracy: number;
  flagged: boolean;
  auto_flagged?: boolean;
  last_reviewed_at: string | null;
  current_streak: number;
  best_streak: number;
  ease_factor: number;
  interval_days: number;
  next_review_at?: string | null;
}

export interface UserStatistics {
  overview: {
    total_decks: number;
    total_cards: number;
    cards_studied: number;
    cards_unstudied: number;
    study_progress_percentage: number;
    flagged_cards: number;
    due_cards: number;
    total_sessions: number;
    total_study_hours: number;
    last_activity: string | null;
    days_active_last_30: number;
  };
  performance: {
    total_attempts: number;
    total_correct: number;
    overall_accuracy: number;
    best_streak: number;
    average_current_streak: number;
  };
  flagged_cards: Array<{
    card_id: string;
    deck_id: string;
    deck_name: string;
    question: string;
    attempts: number;
    correct: number;
    accuracy: number;
    last_reviewed: string | null;
  }>;
  recent_sessions: Array<{
    session_id: string;
    deck_id: string;
    deck_name: string;
    mode: string;
    started_at: string;
    completed_at: string | null;
    cards_studied: number;
    cards_correct: number;
    accuracy: number;
    duration_minutes: number | null;
  }>;
}

export interface UpdateStatsRequest {
  correct: boolean;
  quality?: number;
  sessionId?: string;
  responseTime?: number;
  interactionType?: "flip" | "multiple_choice";
  selectedOptionIndex?: number;
}

export interface StudySession {
  session_id: string;
  deck_id: string;
  deck_name: string;
  mode: string;
  started_at: string;
}

export interface SessionComplete {
  session_id: string;
  completed: boolean;
  completed_at: string;
  duration_seconds: number;
  duration_minutes: number;
  cards_studied: number;
  cards_correct: number;
  accuracy: number;
}

export async function getDeckStats(deckId: string): Promise<DeckStatistics> {
  return apiFetch<DeckStatistics>(`/api/stats/deck/${deckId}`);
}

export async function getUserStats(): Promise<UserStatistics> {
  return apiFetch<UserStatistics>("/api/stats/user");
}

export async function startStudySession(
  deckId: string,
  mode: "flip" | "flashcard" | "multiple_choice" | "flagged_only" | "due_only" | "mixed" = "flip"
): Promise<StudySession> {
  return apiFetch<StudySession>("/api/sessions/start", {
    method: "POST",
    body: JSON.stringify({ deckId, mode }),
  });
}

export async function completeStudySession(
  sessionId: string,
  summary?: { cardsStudied?: number; cardsCorrect?: number }
): Promise<SessionComplete> {
  return apiFetch<SessionComplete>(`/api/sessions/${sessionId}/complete`, {
    method: "POST",
    body: JSON.stringify(summary || {}),
  });
}

export async function updateCardStats(
  cardId: string,
  request: UpdateStatsRequest
): Promise<CardStats> {
  const res = await apiFetch<{ stats: CardStats }>(`/api/cards/${cardId}/stats`, {
    method: "POST",
    body: JSON.stringify(request),
  });
  return res.stats;
}

export async function toggleCardFlag(cardId: string, flagged: boolean): Promise<boolean> {
  const res = await apiFetch<{ flagged: boolean }>(`/api/cards/${cardId}/flag`, {
    method: "POST",
    body: JSON.stringify({ flagged }),
  });
  return res.flagged;
}
