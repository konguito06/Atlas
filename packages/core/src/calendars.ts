import { z } from "zod";
import type { Validated } from "./dates";
import { TIMETABLE_COLORS, type TimetableColor } from "./timetables";

// Outside calendars (roadmap step 9, decision 0011): Google, iCloud or any
// calendar that publishes an iCal link. ATLAS downloads each link, reads it
// (ics.ts) and keeps what it read for the dates around today. They are shown
// in Schedule and read by the assistant, never changed from ATLAS.

/** One date of an outside calendar's event, in local time. */
export interface OutsideEvent {
  /** Unique within its calendar: the event and the date. */
  id: string;
  title: string;
  /** YYYY-MM-DD, local. */
  date: string;
  /** Minutes after midnight; both null for an all-day event. */
  startMinute: number | null;
  endMinute: number | null;
  location: string;
}

export interface CalendarFeedDraft {
  name: string;
  /** The calendar's iCal link: https:// or webcal://. Kept private. */
  url: string;
  color: TimetableColor;
}

export interface CalendarFeed extends CalendarFeedDraft {
  id: string;
  /** What was read the last time it was downloaded. */
  events: OutsideEvent[];
  /** When it was last downloaded and read, or null if never. */
  syncedAt: string | null;
  /** Why the last download failed; null when it worked. */
  error: string | null;
  createdAt: string;
}

/** How long ATLAS waits between downloads of each calendar. */
export const CALENDAR_SYNC_MINUTES = 30;
/** The dates kept from a calendar, around today. */
export const CALENDAR_DAYS_BEFORE = 60;
export const CALENDAR_DAYS_AFTER = 365;

const feedSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Give the calendar a name.")
    .max(100, "Keep the name under 100 characters."),
  url: z
    .string()
    .trim()
    .regex(
      /^(https|webcal):\/\/\S+$/i,
      "Paste the calendar's iCal link: it starts with https:// or webcal://.",
    )
    .max(2000, "That link is too long."),
  color: z.enum(TIMETABLE_COLORS),
});

export function validateCalendarFeed(
  draft: CalendarFeedDraft,
): Validated<CalendarFeedDraft> {
  const parsed = feedSchema.safeParse(draft);
  return parsed.success
    ? { ok: true, value: parsed.data }
    : {
        ok: false,
        message: parsed.error.issues[0]?.message ?? "Check the calendar.",
      };
}

export interface CalendarFeedsData {
  /** Oldest first. */
  listCalendarFeeds(workspaceId: string): Promise<CalendarFeed[]>;
  createCalendarFeed(
    input: { id: string; workspaceId: string } & CalendarFeedDraft,
  ): Promise<CalendarFeed>;
  /** Changes its name, link or colour; what was read is kept. */
  updateCalendarFeed(
    id: string,
    change: Partial<CalendarFeedDraft>,
  ): Promise<CalendarFeed>;
  /**
   * Records a download: with `events` when it worked (replacing what was
   * read before), or with `error` alone, which keeps the last events.
   */
  recordCalendarSync(
    id: string,
    result: { syncedAt: string } & (
      | { events: OutsideEvent[]; error?: undefined }
      | { error: string; events?: undefined }
    ),
  ): Promise<CalendarFeed>;
  deleteCalendarFeed(id: string): Promise<void>;
}

/** How ATLAS downloads a calendar's link (on desktop, in native code). */
export interface CalendarAccess {
  /** Resolves to the iCal text, or rejects with a sentence for a person. */
  fetch(url: string): Promise<string>;
}
