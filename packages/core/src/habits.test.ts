import { describe, expect, test } from "vitest";
import {
  describeHabitDays,
  type Habit,
  habitDueOn,
  habitRate,
  habitStreak,
  validateHabit,
} from "./habits";

// Friday 13 November 2026.
const today = "2026-11-13";
const habit = (
  days: Habit["days"],
  createdAt = "2026-10-01T09:00:00.000Z",
): Habit => ({
  id: "h",
  name: "Read",
  days,
  color: "green",
  createdAt,
});
const daily = habit([1, 2, 3, 4, 5, 6, 7]);
const done = (...dates: string[]) => new Set(dates);

describe("habits", () => {
  test("are checked before they are kept", () => {
    expect(
      validateHabit({ name: " Read ", days: [5, 1, 1], color: "green" }),
    ).toEqual({
      ok: true,
      value: { name: "Read", days: [1, 5], color: "green" },
    });
    expect(
      validateHabit({ name: "", days: [1], color: "green" }),
    ).toMatchObject({
      ok: false,
      message: "Give the habit a name.",
    });
    expect(
      validateHabit({ name: "Read", days: [], color: "green" }),
    ).toMatchObject({
      ok: false,
      message: "Pick at least one day.",
    });
  });

  test("say their days in words", () => {
    expect(describeHabitDays([1, 2, 3, 4, 5, 6, 7])).toBe("Every day");
    expect(describeHabitDays([1, 2, 3, 4, 5])).toBe("Weekdays");
    expect(describeHabitDays([6, 7])).toBe("Weekends");
    expect(describeHabitDays([5, 1, 3])).toBe("Mon, Wed and Fri");
    expect(describeHabitDays([2])).toBe("Every Tuesday");
  });

  test("are due only on their weekdays", () => {
    expect(habitDueOn(habit([5]), today)).toBe(true);
    expect(habitDueOn(habit([1]), today)).toBe(false);
  });

  test("a streak counts days in a row, and today not done yet does not break it", () => {
    expect(habitStreak(daily, done("2026-11-11", "2026-11-12"), today)).toBe(2);
    expect(
      habitStreak(daily, done("2026-11-11", "2026-11-12", today), today),
    ).toBe(3);
    expect(habitStreak(daily, done("2026-11-10", "2026-11-12"), today)).toBe(1);
    expect(habitStreak(daily, done(), today)).toBe(0);
  });

  test("a streak skips the days a habit is not for", () => {
    // Mondays, Wednesdays and Fridays: Wed 11 and Mon 9 count, Thursday is skipped.
    expect(
      habitStreak(habit([1, 3, 5]), done("2026-11-09", "2026-11-11"), today),
    ).toBe(2);
  });

  test("a streak stops at the day the habit was added", () => {
    const fresh = habit([1, 2, 3, 4, 5, 6, 7], "2026-11-12T08:00:00.000Z");
    expect(habitStreak(fresh, done("2026-11-12", today), today)).toBe(2);
  });

  test("how often it was kept counts its days, today only once done", () => {
    expect(
      habitRate(daily, done("2026-11-12", "2026-11-11"), today, 7),
    ).toEqual({
      done: 2,
      due: 6,
    });
    expect(habitRate(daily, done(today), today, 7)).toEqual({
      done: 1,
      due: 7,
    });
    const fresh = habit([1, 2, 3, 4, 5, 6, 7], "2026-11-12T08:00:00.000Z");
    expect(habitRate(fresh, done(), today, 30)).toEqual({ done: 0, due: 1 });
  });
});
