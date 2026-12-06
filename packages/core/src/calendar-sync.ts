import {
  CALENDAR_DAYS_AFTER,
  CALENDAR_DAYS_BEFORE,
  CALENDAR_SYNC_MINUTES,
  type CalendarAccess,
  type CalendarFeed,
  type CalendarFeedsData,
} from "./calendars";
import { toLocalDate } from "./dates";
import { calendarWindow, readCalendar } from "./ics";

/**
 * Downloads one calendar and keeps what it reads for the dates around
 * today. A failure is recorded on the calendar, which keeps what it read
 * last time, and never thrown.
 */
export async function syncCalendar(
  data: CalendarFeedsData,
  access: CalendarAccess,
  feed: CalendarFeed,
  now: Date = new Date(),
): Promise<CalendarFeed> {
  const syncedAt = now.toISOString();
  let text: string;
  try {
    text = await access.fetch(feed.url);
  } catch (cause) {
    return data.recordCalendarSync(feed.id, {
      syncedAt,
      error:
        cause instanceof Error
          ? cause.message
          : typeof cause === "string"
            ? cause
            : "The calendar could not be downloaded.",
    });
  }
  if (!/BEGIN:VCALENDAR/i.test(text)) {
    return data.recordCalendarSync(feed.id, {
      syncedAt,
      error:
        "That link did not lead to a calendar. Use the calendar's iCal link, not the page you see it on.",
    });
  }
  const { from, to } = calendarWindow(
    toLocalDate(now),
    CALENDAR_DAYS_BEFORE,
    CALENDAR_DAYS_AFTER,
  );
  return data.recordCalendarSync(feed.id, {
    syncedAt,
    events: readCalendar(text, from, to),
  });
}

/** Whether a calendar is due to be downloaded again. */
export function calendarIsStale(feed: CalendarFeed, now: Date): boolean {
  return (
    feed.syncedAt === null ||
    now.getTime() - new Date(feed.syncedAt).getTime() >=
      CALENDAR_SYNC_MINUTES * 60_000
  );
}
