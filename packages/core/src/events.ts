import { z } from "zod";
import { addDays, type Validated } from "./dates";
import {
  lastRepeat,
  nextRepeat,
  type RepeatRule,
  repeatRuleSchema,
  repeatsOn,
} from "./recurrence";
import { TIMETABLE_COLORS, type TimetableColor } from "./timetables";

export const EVENT_TITLE_MAX_LENGTH = 100;
export const EVENT_LOCATION_MAX_LENGTH = 100;
export const EVENT_NOTES_MAX_LENGTH = 5000;

/**
 * How an event repeats: a rule from its date, and the dates taken out of
 * the series (an occurrence deleted, or edited into an event of its own).
 */
export interface EventRepeat extends RepeatRule {
  skipped: string[];
}

/**
 * What a person fills in for something that happens on a date: a meeting,
 * a trip, a study session. It can repeat; one stored event is then the
 * whole series, and the calendar works out each occurrence.
 */
export interface CalendarEventDraft {
  title: string;
  /** Calendar date, YYYY-MM-DD, with no time zone. */
  date: string;
  /** Minutes after midnight. Both null means the event takes the whole day. */
  startMinute: number | null;
  endMinute: number | null;
  location: string;
  notes: string;
  /** Events share the timetable's palette, so colours mean one thing. */
  color: TimetableColor;
  /** How it repeats; absent or null for a single event. */
  repeat?: EventRepeat | null;
  /**
   * Set on a time block: the task or exam it is time for (decision 0005).
   * Always optional; absent on an update keeps what it was.
   */
  taskId?: string | null;
  examId?: string | null;
  /**
   * Minutes before it to remind the person, or null for no reminder.
   * Absent on an update keeps what it was.
   */
  reminder?: number | null;
}

export interface CalendarEvent extends CalendarEventDraft {
  id: string;
  createdAt: string;
}

const eventSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1, "Give the event a title.")
      .max(
        EVENT_TITLE_MAX_LENGTH,
        `Keep the title under ${EVENT_TITLE_MAX_LENGTH} characters.`,
      ),
    date: z.iso.date("Pick the date of the event."),
    startMinute: z.number().int().min(0).max(1439).nullable(),
    endMinute: z.number().int().min(1).max(1440).nullable(),
    location: z
      .string()
      .trim()
      .max(
        EVENT_LOCATION_MAX_LENGTH,
        `Keep the location under ${EVENT_LOCATION_MAX_LENGTH} characters.`,
      ),
    notes: z
      .string()
      .max(
        EVENT_NOTES_MAX_LENGTH,
        `Keep the notes under ${EVENT_NOTES_MAX_LENGTH} characters.`,
      ),
    color: z.enum(TIMETABLE_COLORS),
    repeat: repeatRuleSchema
      .extend({ skipped: z.array(z.iso.date()) })
      .nullable()
      .optional(),
    reminder: z.number().int().min(0).max(2880).nullable().optional(),
    taskId: z.string().nullable().optional(),
    examId: z.string().nullable().optional(),
  })
  .refine(
    (event) => (event.startMinute === null) === (event.endMinute === null),
    { message: "Give both a start and an end time, or neither." },
  )
  .refine(
    (event) =>
      event.startMinute === null ||
      event.endMinute === null ||
      event.endMinute > event.startMinute,
    { message: "The end must be after the start." },
  )
  .refine((event) => !event.repeat?.until || event.repeat.until >= event.date, {
    message: "The repeat must end on or after the event's date.",
  });

export function validateEvent(
  draft: CalendarEventDraft,
): Validated<CalendarEventDraft> {
  const parsed = eventSchema.safeParse(draft);
  return parsed.success
    ? { ok: true, value: parsed.data }
    : {
        ok: false,
        message: parsed.error.issues[0]?.message ?? "Check the event.",
      };
}

/** Whether an event, or one of its repeats, falls on a date. */
export function eventOccursOn(event: CalendarEvent, date: string): boolean {
  if (!event.repeat) return event.date === date;
  return (
    repeatsOn(event.date, event.repeat, date) &&
    !event.repeat.skipped.includes(date)
  );
}

/**
 * The event as it happens on one date: the series' event with that date.
 * Its id is the series', so opening it opens the series.
 */
export function occurrenceOn(
  event: CalendarEvent,
  date: string,
): CalendarEvent {
  return date === event.date ? event : { ...event, date };
}

/** The first occurrence on or after a date, or none. */
export function nextOccurrence(
  event: CalendarEvent,
  onOrAfter: string,
): CalendarEvent | undefined {
  if (!event.repeat) return event.date >= onOrAfter ? event : undefined;
  let date: string | null = onOrAfter;
  if (!eventOccursOn(event, date)) {
    date = nextRepeat(event.date, event.repeat, date);
    while (date !== null && event.repeat.skipped.includes(date)) {
      date = nextRepeat(event.date, event.repeat, date);
    }
  }
  return date === null ? undefined : occurrenceOn(event, date);
}

/**
 * The last occurrence, or none for a series that goes on forever. Every
 * occurrence skipped leaves the series with none.
 */
export function lastOccurrence(
  event: CalendarEvent,
): CalendarEvent | undefined {
  if (!event.repeat) return event;
  const repeat = event.repeat;
  let date = lastRepeat(event.date, repeat);
  if (date === null) return undefined;
  while (date !== null && repeat.skipped.includes(date)) {
    // Walk back to the occurrence before the skipped one.
    let day = addDays(date, -1);
    date = null;
    for (; day >= event.date; day = addDays(day, -1)) {
      if (repeatsOn(event.date, repeat, day)) {
        date = day;
        break;
      }
    }
  }
  return date === null ? undefined : occurrenceOn(event, date);
}

/**
 * Events today or later, soonest first; whole-day ones lead their day. A
 * repeating event appears once, at its next occurrence.
 */
export function upcomingEvents(
  events: CalendarEvent[],
  today: string,
): CalendarEvent[] {
  return events
    .flatMap((event) => {
      const next = nextOccurrence(event, today);
      return next ? [next] : [];
    })
    .sort(
      (a, b) =>
        a.date.localeCompare(b.date) ||
        (a.startMinute ?? -1) - (b.startMinute ?? -1) ||
        a.title.localeCompare(b.title),
    );
}

export interface EventsData {
  listEvents(workspaceId: string): Promise<CalendarEvent[]>;
  createEvent(
    input: { id: string; workspaceId: string } & CalendarEventDraft,
  ): Promise<CalendarEvent>;
  /** Leaving `repeat` out keeps how it repeats; null stops it repeating. */
  updateEvent(id: string, draft: CalendarEventDraft): Promise<CalendarEvent>;
  deleteEvent(id: string): Promise<void>;
}
