import type { DocumentSummary } from "./data";
import { toLocalDate } from "./dates";
import { type CalendarEvent, lastOccurrence } from "./events";
import type { DocumentLink } from "./links";

// Auto-delete (decision 0006): a document set to it moves to the trash once
// every event it is linked to has ended. Tasks and exams it is linked to do
// not count, and a document linked to no event never moves.

/** Whether an event is over at `now`, read as the device's local time. */
export function eventHasEnded(event: CalendarEvent, now: Date): boolean {
  const today = toLocalDate(now);
  if (event.date !== today) return event.date < today;
  // An all-day event lasts until the day is over.
  if (event.endMinute === null) return false;
  return now.getHours() * 60 + now.getMinutes() >= event.endMinute;
}

/**
 * The latest occurrence among a document's linked events, which decides
 * when it goes; for a repeating event, its last occurrence. Undefined when
 * it is linked to no event, or to one that repeats forever, so it never goes.
 */
export function lastLinkedEvent(
  documentId: string,
  links: DocumentLink[],
  events: CalendarEvent[],
): CalendarEvent | undefined {
  const linked = new Set(
    links
      .filter((link) => link.documentId === documentId && link.kind === "event")
      .map((link) => link.targetId),
  );
  const lasts = events
    .filter((event) => linked.has(event.id))
    .map((event) => lastOccurrence(event));
  if (lasts.some((last) => last === undefined)) return undefined;
  return (lasts as CalendarEvent[])
    .sort(
      (a, b) =>
        a.date.localeCompare(b.date) ||
        (a.endMinute ?? 1440) - (b.endMinute ?? 1440),
    )
    .at(-1);
}

/** The documents set to auto-delete whose events are all over. */
export function documentsDueForTrash(
  documents: DocumentSummary[],
  links: DocumentLink[],
  events: CalendarEvent[],
  now: Date,
): string[] {
  return documents
    .filter((document) => document.autoTrash)
    .filter((document) => {
      const last = lastLinkedEvent(document.id, links, events);
      return last !== undefined && eventHasEnded(last, now);
    })
    .map((document) => document.id);
}
