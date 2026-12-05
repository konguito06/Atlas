import { z } from "zod";
import {
  addDays,
  DISPLAY_LOCALE,
  daysBetween,
  formatLocalDate,
  parseLocalDate,
} from "./dates";
import { WEEKDAYS, type Weekday, weekdayName } from "./timetables";

// Repeat rules for events and tasks: every N days, weeks (on chosen
// weekdays), months or years, from a first date, forever or until a date.
// Dates are calendar days with no time zone, like every date in ATLAS.

export const REPEAT_FREQUENCIES = [
  "daily",
  "weekly",
  "monthly",
  "yearly",
] as const;
export type RepeatFrequency = (typeof REPEAT_FREQUENCIES)[number];

export const REPEAT_INTERVAL_MAX = 99;

export interface RepeatRule {
  frequency: RepeatFrequency;
  /** Every how many days, weeks, months or years: 1 or more. */
  interval: number;
  /**
   * For weekly rules, the weekdays it falls on. Empty means the weekday of
   * the first date.
   */
  weekdays: Weekday[];
  /** The last date it can fall on, or null for forever. */
  until: string | null;
}

/** How far ahead a search for the next date looks before giving up. */
const SEARCH_DAYS = 366 * 5;

export const repeatRuleSchema = z.object({
  frequency: z.enum(REPEAT_FREQUENCIES),
  interval: z
    .number()
    .int()
    .min(1, "Repeat at least every 1.")
    .max(REPEAT_INTERVAL_MAX, `Repeat at most every ${REPEAT_INTERVAL_MAX}.`),
  weekdays: z
    .array(z.union(WEEKDAYS.map((day) => z.literal(day))))
    .transform((days) => [...new Set(days)].sort((a, b) => a - b)),
  until: z.iso.date().nullable(),
});

function weekdayOfDate(date: string): Weekday {
  return (parseLocalDate(date).getDay() || 7) as Weekday;
}

function daysInMonth(year: number, month: number): number {
  return new Date(year, month + 1, 0).getDate();
}

/** The weekdays a weekly rule falls on. */
export function weeklyDays(rule: RepeatRule, start: string): Weekday[] {
  return rule.weekdays.length > 0 ? rule.weekdays : [weekdayOfDate(start)];
}

/** Whether a rule that starts on `start` falls on `date`. */
export function repeatsOn(
  start: string,
  rule: RepeatRule,
  date: string,
): boolean {
  if (date < start || (rule.until !== null && date > rule.until)) return false;
  const from = parseLocalDate(start);
  const on = parseLocalDate(date);
  switch (rule.frequency) {
    case "daily":
      return daysBetween(start, date) % rule.interval === 0;
    case "weekly": {
      if (!weeklyDays(rule, start).includes(weekdayOfDate(date))) return false;
      const mondayOf = (value: string) =>
        addDays(value, 1 - weekdayOfDate(value));
      const weeks = daysBetween(mondayOf(start), mondayOf(date)) / 7;
      return weeks % rule.interval === 0;
    }
    case "monthly": {
      const months =
        (on.getFullYear() - from.getFullYear()) * 12 +
        (on.getMonth() - from.getMonth());
      // The 31st falls on the last day of a shorter month.
      const day = Math.min(
        from.getDate(),
        daysInMonth(on.getFullYear(), on.getMonth()),
      );
      return months % rule.interval === 0 && on.getDate() === day;
    }
    case "yearly": {
      const years = on.getFullYear() - from.getFullYear();
      const day = Math.min(
        from.getDate(),
        daysInMonth(on.getFullYear(), from.getMonth()),
      );
      return (
        years % rule.interval === 0 &&
        on.getMonth() === from.getMonth() &&
        on.getDate() === day
      );
    }
  }
}

/** The first date after `after` the rule falls on, or null if none is left. */
export function nextRepeat(
  start: string,
  rule: RepeatRule,
  after: string,
): string | null {
  let date = addDays(after < start ? addDays(start, -1) : after, 1);
  for (let step = 0; step < SEARCH_DAYS; step++) {
    if (rule.until !== null && date > rule.until) return null;
    if (repeatsOn(start, rule, date)) return date;
    date = addDays(date, 1);
  }
  return null;
}

/** The last date the rule falls on, or null when it goes on forever. */
export function lastRepeat(start: string, rule: RepeatRule): string | null {
  if (rule.until === null) return null;
  for (let date = rule.until; date >= start; date = addDays(date, -1)) {
    if (repeatsOn(start, rule, date)) return date;
  }
  return start;
}

function ordinal(day: number): string {
  const tens = day % 100;
  if (tens >= 11 && tens <= 13) return `${day}th`;
  return `${day}${["th", "st", "nd", "rd"][day % 10] ?? "th"}`;
}

/** The rule in words: "Every 2 weeks on Mon and Wed, until 20 Dec". */
export function describeRepeat(
  start: string,
  rule: RepeatRule,
  today: string,
  locale: string = DISPLAY_LOCALE,
): string {
  const units = {
    daily: "day",
    weekly: "week",
    monthly: "month",
    yearly: "year",
  };
  const unit = units[rule.frequency];
  let text =
    rule.interval === 1
      ? rule.frequency === "daily"
        ? "Every day"
        : `Every ${unit}`
      : `Every ${rule.interval} ${unit}s`;
  const from = parseLocalDate(start);
  if (rule.frequency === "weekly") {
    const days = weeklyDays(rule, start).map((day) =>
      weekdayName(day, "short", locale),
    );
    text += ` on ${
      days.length > 1
        ? `${days.slice(0, -1).join(", ")} and ${days.at(-1)}`
        : days[0]
    }`;
  } else if (rule.frequency === "monthly") {
    text += ` on the ${ordinal(from.getDate())}`;
  } else if (rule.frequency === "yearly") {
    text += ` on ${new Intl.DateTimeFormat(locale, {
      day: "numeric",
      month: "long",
    }).format(from)}`;
  }
  if (rule.until !== null) {
    text += `, until ${formatLocalDate(rule.until, today)}`;
  }
  return text;
}
