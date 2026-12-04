export interface Sm2PreviousState {
  easeFactor: number;
  intervalDays: number;
  repetitions: number;
  currentStreak: number;
  bestStreak: number;
}

export interface Sm2Result {
  quality: number;
  correct: boolean;
  easeFactor: number;
  intervalDays: number;
  repetitions: number;
  currentStreak: number;
  bestStreak: number;
  nextReviewAt: string;
}

/**
 * Pure SM-2 spaced repetition update.
 * Quality scale: 1 = Again, 3 = Hard, 4 = Good, 5 = Easy (0-5 supported).
 */
export function calculateSm2(
  prev: Partial<Sm2PreviousState>,
  qualityOrCorrect: number | boolean,
  now: Date = new Date()
): Sm2Result {
  const quality =
    typeof qualityOrCorrect === "boolean"
      ? qualityOrCorrect
        ? 4
        : 1
      : Math.max(0, Math.min(5, Math.round(qualityOrCorrect)));

  const correct = quality >= 3;
  const prevEase = typeof prev.easeFactor === "number" && prev.easeFactor >= 1.3 ? prev.easeFactor : 2.5;
  const prevInterval = typeof prev.intervalDays === "number" && prev.intervalDays >= 0 ? prev.intervalDays : 0;
  const prevReps = typeof prev.repetitions === "number" && prev.repetitions >= 0 ? prev.repetitions : 0;
  const prevStreak = typeof prev.currentStreak === "number" && prev.currentStreak >= 0 ? prev.currentStreak : 0;
  const prevBest = typeof prev.bestStreak === "number" && prev.bestStreak >= 0 ? prev.bestStreak : 0;

  let repetitions: number;
  let intervalDays: number;
  let currentStreak: number;

  if (!correct) {
    repetitions = 0;
    intervalDays = 1;
    currentStreak = 0;
  } else {
    if (prevReps === 0) {
      intervalDays = 1;
    } else if (prevReps === 1) {
      intervalDays = 6;
    } else {
      intervalDays = Math.max(1, Math.round(prevInterval * prevEase));
    }
    repetitions = prevReps + 1;
    currentStreak = prevStreak + 1;
  }

  // Easy bonus slightly extends initial interval
  if (quality === 5 && repetitions === 1) {
    intervalDays = 3;
  }

  const rawEase = prevEase + (0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02));
  const easeFactor = Math.max(1.3, Number(rawEase.toFixed(2)));
  const bestStreak = Math.max(prevBest, currentStreak);
  const nextReviewAt = new Date(now.getTime() + intervalDays * 86_400_000).toISOString();

  return {
    quality,
    correct,
    easeFactor,
    intervalDays,
    repetitions,
    currentStreak,
    bestStreak,
    nextReviewAt,
  };
}
