import { apiFetch } from "@/lib/api";

export interface StudyPreferences {
  theme?: "light" | "dark" | "system";
  autoAdvance?: boolean;
  showFeedback?: boolean;
  studyMode?: "flip" | "multiple";
  cardsPerSession?: number;
  shuffleCards?: boolean;
}

export interface UserProfile {
  id: string;
  email: string | null;
  display_name: string | null;
  avatar_url: string | null;
  study_preferences: StudyPreferences;
  created_at: string;
  updated_at: string;
}

export async function getProfile(): Promise<UserProfile> {
  const res = await apiFetch<{ profile: UserProfile }>("/api/profile");
  return res.profile;
}

export async function updateProfile(updates: {
  display_name?: string | null;
  avatar_url?: string | null;
  study_preferences?: StudyPreferences;
}): Promise<UserProfile> {
  const res = await apiFetch<{ profile: UserProfile }>("/api/profile", {
    method: "PUT",
    body: JSON.stringify(updates),
  });
  return res.profile;
}

export async function deleteAccount(): Promise<void> {
  await apiFetch("/api/profile", { method: "DELETE" });
}
