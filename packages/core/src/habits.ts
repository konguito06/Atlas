import { z } from "zod";
import { addDays, toLocalDate, type Validated } from "./dates";
import { weekdayOf } from "./schedule";
import {
  TIMETABLE_COLORS,
  type TimetableColor,
  type Weekday,
  weekdayName,
} from "./timetables";

// Habits (roadmap step 10): something done on given weekdays, ticked off
// day by day. Nothing is stored but the habit and the days it was done;
// streaks and how often it was kept are worked out from those.

export interface HabitDraft {
  name: string;
  /** The ISO weekdays it is for (1 Monday … 7 Sunday); all seven is daily. */
  days: Weekday[];
  color: TimetableColor;
}

export interface Habit extends HabitDraft {
  id: string;
  createdAt: string;
}

/** A day a habit was done. */
export interface HabitCheck {
  habitId: string;
  /** YYYY-MM-DD, local. */
  date: string;
}

export const HABIT_NAME_MAX_LENGTH = 100;
export const ALL_WEEKDAYS: Weekday[] = [1, 2, 3, 4, 5, 6, 7];

const habitSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Give the habit a name.")
    .max(
      HABIT_NAME_MAX_LENGTH,
      `Keep the name under ${HABIT_NAME_MAX_LENGTH} characters.`,
    ),
  days: z
    .array(z.number().int().min(1).max(7))
    .min(1, "Pick at least one day.")
    .transform((days) => [...new Set(days)].sort((a, b) => a - b) as Weekday[]),
  color: z.enum(TIMETABLE_COLORS),
});

export function validateHabit(draft: HabitDraft): Validated<HabitDraft> {
  const parsed = habitSchema.safeParse(draft);
  return parsed.success
    ? { ok: true, value: parsed.data }
    : {
        ok: false,
        message: parsed.error.issues[0]?.message ?? "Check the habit.",
      };
}

/** Whether a habit is for that date's weekday. */
export function habitDueOn(habit: Pick<Habit, "days">, date: string): boolean {
  return habit.days.includes(weekdayOf(date));
}

/** "Every day", "Weekdays", "Weekends" or "Mon, Wed and Fri". */
export function describeHabitDays(days: Weekday[]): string {
  const sorted = [...new Set(days)].sort((a, b) => a - b);
  if (sorted.length === 7) return "Every day";
  if (sorted.join() === "1,2,3,4,5") return "Weekdays";
  if (sorted.join() === "6,7") return "Weekends";
  const names = sorted.map((day) => weekdayName(day, "short"));
  return names.length === 1
    ? `Every ${weekdayName(sorted[0] as Weekday, "long")}`
    : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

/** The first day a habit counts from: the day it was added. */
function startOf(habit: Habit): string {
  return toLocalDate(new Date(habit.createdAt));
}

/**
 * How many of its days in a row a habit has been done, up to today. Today
 * not done yet does not break it; any earlier day it was for and was not
 * done does.
 */
export function habitStreak(
  habit: Habit,
  done: ReadonlySet<string>,
  today: string,
): number {
  const start = startOf(habit);
  let streak = 0;
  for (
    let date = today, step = 0;
    step < 3660;
    date = addDays(date, -1), step++
  ) {
    if (!habitDueOn(habit, date)) continue;
    if (done.has(date)) {
      streak++;
    } else if (date !== today) {
      break;
    }
    if (date <= start) break;
  }
  return streak;
}

/**
 * How often a habit was kept over the last `days` days, today included only
 * once it is done: the days it was for and how many of them it was done.
 */
export function habitRate(
  habit: Habit,
  done: ReadonlySet<string>,
  today: string,
  days = 30,
): { done: number; due: number } {
  const start = startOf(habit);
  let due = 0;
  let kept = 0;
  for (let step = 0; step < days; step++) {
    const date = addDays(today, -step);
    if (date < start) break;
    if (!habitDueOn(habit, date)) continue;
    if (done.has(date)) {
      kept++;
      due++;
    } else if (date !== today) {
      due++;
    }
  }
  return { done: kept, due };
}

/** The dates each habit was done, by habit. */
export function checksByHabit(checks: HabitCheck[]): Map<string, Set<string>> {
  const byHabit = new Map<string, Set<string>>();
  for (const check of checks) {
    const dates = byHabit.get(check.habitId) ?? new Set<string>();
    dates.add(check.date);
    byHabit.set(check.habitId, dates);
  }
  return byHabit;
}

export interface HabitsData {
  /** Oldest first. */
  listHabits(workspaceId: string): Promise<Habit[]>;
  /** `createdAt` is given only when putting a deleted habit back. */
  createHabit(
    input: { id: string; workspaceId: string; createdAt?: string } & HabitDraft,
  ): Promise<Habit>;
  updateHabit(id: string, draft: HabitDraft): Promise<Habit>;
  /** Removes the habit and the days it was done. */
  deleteHabit(id: string): Promise<void>;
  /** The days habits were done between two dates, inclusive. */
  listHabitChecks(
    workspaceId: string,
    from: string,
    to: string,
  ): Promise<HabitCheck[]>;
  /** Marks a habit done, or not done, on a date. */
  setHabitCheck(habitId: string, date: string, done: boolean): Promise<void>;
}
