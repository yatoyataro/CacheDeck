import { describe, expect, it } from "vitest";
import { calculateSm2 } from "../server/sm2";

describe("calculateSm2", () => {
  const now = new Date("2026-12-04T00:00:00.000Z");

  it("schedules 1 day on first Good (4) review", () => {
    const res = calculateSm2({}, 4, now);
    expect(res.correct).toBe(true);
    expect(res.repetitions).toBe(1);
    expect(res.intervalDays).toBe(1);
    expect(res.currentStreak).toBe(1);
    expect(res.easeFactor).toBeGreaterThanOrEqual(1.3);
  });

  it("schedules 6 days on second Good (4) review and scales by ease factor on third", () => {
    const second = calculateSm2({ repetitions: 1, intervalDays: 1, easeFactor: 2.5, currentStreak: 1, bestStreak: 1 }, 4, now);
    expect(second.repetitions).toBe(2);
    expect(second.intervalDays).toBe(6);

    const third = calculateSm2(second, 4, now);
    expect(third.repetitions).toBe(3);
    expect(third.intervalDays).toBe(15);
    expect(third.bestStreak).toBe(3);
  });

  it("resets repetitions and streak on Again (1) while keeping ease factor >= 1.3", () => {
    const res = calculateSm2({ repetitions: 4, intervalDays: 30, easeFactor: 1.35, currentStreak: 4, bestStreak: 4 }, 1, now);
    expect(res.correct).toBe(false);
    expect(res.repetitions).toBe(0);
    expect(res.intervalDays).toBe(1);
    expect(res.currentStreak).toBe(0);
    expect(res.bestStreak).toBe(4);
    expect(res.easeFactor).toBeGreaterThanOrEqual(1.3);
  });

  it("supports boolean fallback (true -> quality 4, false -> quality 1)", () => {
    expect(calculateSm2({}, true, now).quality).toBe(4);
    expect(calculateSm2({}, false, now).quality).toBe(1);
  });
});
