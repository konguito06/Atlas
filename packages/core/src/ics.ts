import type { OutsideEvent } from "./calendars";
import { addDays, parseLocalDate, toLocalDate } from "./dates";

// Reads an iCalendar file (RFC 5545), as Google and iCloud publish them,
// into the dates of its events in local time, for a window of dates. Only
// what a calendar view needs is read: title, place, start and end, how it
// repeats, its exceptions and cancelled dates. Anything it cannot read is
// skipped rather than guessed.

/** A day and a clock time with no zone. */
interface Wall {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
}

/** A start or end as written: a date, or a time that is UTC, zoned or floating. */
type Stamp =
  | { allDay: true; wall: Wall }
  | { allDay: false; wall: Wall; zone: "utc" | "local" | string };

interface Property {
  name: string;
  params: Record<string, string>;
  value: string;
}

interface RawEvent {
  uid: string;
  title: string;
  location: string;
  start: Stamp;
  end: Stamp | null;
  /** Length in minutes, from DURATION, when there is no end. */
  duration: number | null;
  rrule: Record<string, string> | null;
  /** Dates (YYYY-MM-DD, as written) that are left out of the series. */
  exdates: Set<string>;
  /** Set on a changed date of a series: the date it replaces. */
  recurrenceId: string | null;
  cancelled: boolean;
}

/** The most dates read from one calendar, so a huge file cannot stall. */
const MAX_DATES = 5000;

function unescapeText(value: string): string {
  return value.replace(/\\([nN,;\\])/g, (_, char: string) =>
    char === "n" || char === "N" ? "\n" : char,
  );
}

function parseLine(line: string): Property | null {
  let quoted = false;
  let colon = -1;
  for (let index = 0; index < line.length; index++) {
    const char = line[index];
    if (char === '"') quoted = !quoted;
    else if (char === ":" && !quoted) {
      colon = index;
      break;
    }
  }
  if (colon < 0) return null;
  const [name = "", ...rawParams] = line.slice(0, colon).split(";");
  const params: Record<string, string> = {};
  for (const param of rawParams) {
    const equals = param.indexOf("=");
    if (equals > 0) {
      params[param.slice(0, equals).toUpperCase()] = param
        .slice(equals + 1)
        .replace(/^"|"$/g, "");
    }
  }
  return { name: name.toUpperCase(), params, value: line.slice(colon + 1) };
}

function parseStamp(property: Property): Stamp | null {
  const match = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?$/.exec(
    property.value.trim(),
  );
  if (!match) return null;
  const wall: Wall = {
    year: Number(match[1]),
    month: Number(match[2]),
    day: Number(match[3]),
    hour: Number(match[4] ?? 0),
    minute: Number(match[5] ?? 0),
  };
  if (match[4] === undefined || property.params.VALUE === "DATE") {
    return { allDay: true, wall };
  }
  const zone = match[7] ? "utc" : (property.params.TZID ?? "local");
  return { allDay: false, wall, zone };
}

/** Minutes in an ISO 8601 duration such as PT1H30M or P1D. */
function parseDuration(value: string): number | null {
  const match =
    /^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(
      value.trim(),
    );
  if (!match) return null;
  const [, sign, weeks, days, hours, minutes] = match;
  const total =
    Number(weeks ?? 0) * 7 * 1440 +
    Number(days ?? 0) * 1440 +
    Number(hours ?? 0) * 60 +
    Number(minutes ?? 0);
  return sign === "-" ? -total : total;
}

const dateKey = (wall: Pick<Wall, "year" | "month" | "day">) =>
  `${wall.year}-${String(wall.month).padStart(2, "0")}-${String(wall.day).padStart(2, "0")}`;

/** How far a zone's clocks are ahead of UTC at a moment, in milliseconds. */
function zoneOffset(zone: string, at: number): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: zone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(new Date(at));
  const get = (type: string) =>
    Number(parts.find((part) => part.type === type)?.value ?? 0);
  const asUtc = Date.UTC(
    get("year"),
    get("month") - 1,
    get("day"),
    get("hour"),
    get("minute"),
    get("second"),
  );
  return asUtc - Math.floor(at / 1000) * 1000;
}

/** The moment a wall time names, in UTC, in a zone, or on this device. */
function momentOf(wall: Wall, zone: "utc" | "local" | string): Date {
  const { year, month, day, hour, minute } = wall;
  if (zone === "local") return new Date(year, month - 1, day, hour, minute);
  const guess = Date.UTC(year, month - 1, day, hour, minute);
  if (zone === "utc") return new Date(guess);
  try {
    const first = zoneOffset(zone, guess);
    let at = guess - first;
    const second = zoneOffset(zone, at);
    if (second !== first) at = guess - second;
    return new Date(at);
  } catch {
    // A zone this device does not know (some Outlook names): read it as
    // local time rather than leave the event out.
    return new Date(year, month - 1, day, hour, minute);
  }
}

function readEvents(text: string): RawEvent[] {
  const lines = text.replace(/\r?\n[ \t]/g, "").split(/\r?\n/);
  const events: RawEvent[] = [];
  let current: Property[] | null = null;
  let nested = 0;
  for (const line of lines) {
    if (/^BEGIN:VEVENT$/i.test(line)) {
      current = [];
      nested = 0;
    } else if (/^END:VEVENT$/i.test(line)) {
      if (current) {
        const event = toRawEvent(current);
        if (event) events.push(event);
      }
      current = null;
    } else if (current) {
      // Alarms and other parts inside an event are not read.
      if (/^BEGIN:/i.test(line)) nested++;
      else if (/^END:/i.test(line)) nested--;
      else if (nested === 0) {
        const property = parseLine(line);
        if (property) current.push(property);
      }
    }
  }
  return events;
}

function toRawEvent(properties: Property[]): RawEvent | null {
  const find = (name: string) =>
    properties.find((property) => property.name === name);
  const startProperty = find("DTSTART");
  const start = startProperty ? parseStamp(startProperty) : null;
  if (!start) return null;
  const endProperty = find("DTEND");
  const durationProperty = find("DURATION");
  const rruleProperty = find("RRULE");
  const exdates = new Set<string>();
  for (const property of properties.filter((each) => each.name === "EXDATE")) {
    for (const value of property.value.split(",")) {
      const stamp = parseStamp({ ...property, value });
      if (stamp) exdates.add(dateKey(stamp.wall));
    }
  }
  const recurrence = find("RECURRENCE-ID");
  const recurrenceStamp = recurrence ? parseStamp(recurrence) : null;
  return {
    uid: find("UID")?.value.trim() || crypto.randomUUID(),
    title: unescapeText(find("SUMMARY")?.value ?? "").trim() || "Busy",
    location: unescapeText(find("LOCATION")?.value ?? "").trim(),
    start,
    end: endProperty ? parseStamp(endProperty) : null,
    duration: durationProperty ? parseDuration(durationProperty.value) : null,
    rrule: rruleProperty
      ? Object.fromEntries(
          rruleProperty.value.split(";").map((part) => {
            const [key = "", value = ""] = part.split("=");
            return [key.toUpperCase(), value.toUpperCase()];
          }),
        )
      : null,
    exdates,
    recurrenceId: recurrenceStamp ? dateKey(recurrenceStamp.wall) : null,
    cancelled: find("STATUS")?.value.trim().toUpperCase() === "CANCELLED",
  };
}

const WEEKDAY_CODES = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];

function daysInMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate();
}

/** The days of a month a rule picks: "2MO", "-1FR", "15", "-1", or the start's day. */
function daysPicked(
  year: number,
  month: number,
  rule: Record<string, string>,
  startDay: number,
): number[] {
  const length = daysInMonth(year, month);
  if (rule.BYDAY) {
    const days: number[] = [];
    for (const part of rule.BYDAY.split(",")) {
      const match = /^([+-]?\d+)?(SU|MO|TU|WE|TH|FR|SA)$/.exec(part);
      if (!match) continue;
      const weekday = WEEKDAY_CODES.indexOf(match[2] ?? "");
      const matching: number[] = [];
      for (let day = 1; day <= length; day++) {
        if (new Date(year, month - 1, day).getDay() === weekday) {
          matching.push(day);
        }
      }
      if (match[1] === undefined) days.push(...matching);
      else {
        const nth = Number(match[1]);
        const day =
          nth > 0 ? matching[nth - 1] : matching[matching.length + nth];
        if (day !== undefined) days.push(day);
      }
    }
    return days.sort((a, b) => a - b);
  }
  if (rule.BYMONTHDAY) {
    return rule.BYMONTHDAY.split(",")
      .map(Number)
      .map((day) => (day < 0 ? length + day + 1 : day))
      .filter((day) => day >= 1 && day <= length)
      .sort((a, b) => a - b);
  }
  return startDay <= length ? [startDay] : [];
}

/** The dates (YYYY-MM-DD) a series starts on, in its own calendar, up to `last`. */
function seriesDates(event: RawEvent, last: string): string[] {
  const first = dateKey(event.start.wall);
  const rule = event.rrule;
  if (!rule) return [first];
  const interval = Math.max(1, Number(rule.INTERVAL ?? 1) || 1);
  const count = rule.COUNT ? Number(rule.COUNT) : Number.POSITIVE_INFINITY;
  const untilMatch = rule.UNTIL
    ? /^(\d{4})(\d{2})(\d{2})/.exec(rule.UNTIL)
    : null;
  const until = untilMatch
    ? `${untilMatch[1]}-${untilMatch[2]}-${untilMatch[3]}`
    : last;
  const end = until < last ? until : last;
  const { year, month, day } = event.start.wall;
  const dates: string[] = [];
  const push = (date: string) => {
    if (date >= first && date <= end && dates.length < count) dates.push(date);
  };
  const done = () => dates.length >= count;

  if (rule.FREQ === "DAILY") {
    for (
      let date = first, step = 0;
      date <= end && !done() && step < MAX_DATES;
      date = addDays(date, interval), step++
    ) {
      push(date);
    }
  } else if (rule.FREQ === "WEEKLY") {
    const weekdays = rule.BYDAY
      ? rule.BYDAY.split(",")
          .map((code) => WEEKDAY_CODES.indexOf(code.replace(/^[+-]?\d+/, "")))
          .filter((weekday) => weekday >= 0)
      : [parseLocalDate(first).getDay()];
    // Weeks start on Monday, as iCalendar's default WKST does.
    const startWeekday = parseLocalDate(first).getDay() || 7;
    let monday = addDays(first, 1 - startWeekday);
    for (let step = 0; monday <= end && !done() && step < MAX_DATES; step++) {
      for (const offset of [1, 2, 3, 4, 5, 6, 0].filter((weekday) =>
        weekdays.includes(weekday),
      )) {
        push(addDays(monday, (offset || 7) - 1));
      }
      monday = addDays(monday, 7 * interval);
    }
  } else if (rule.FREQ === "MONTHLY" || rule.FREQ === "YEARLY") {
    const months = rule.FREQ === "YEARLY" ? 12 * interval : interval;
    const byMonth = rule.BYMONTH?.split(",").map(Number);
    for (let step = 0; !done() && step < 1200; step++) {
      const at = new Date(year, month - 1 + step * months, 1);
      if (toLocalDate(at) > end) break;
      const monthsInPeriod =
        rule.FREQ === "YEARLY" && byMonth?.length
          ? byMonth.map((each) => new Date(at.getFullYear(), each - 1, 1))
          : [at];
      for (const each of monthsInPeriod) {
        for (const picked of daysPicked(
          each.getFullYear(),
          each.getMonth() + 1,
          rule,
          day,
        )) {
          push(
            toLocalDate(new Date(each.getFullYear(), each.getMonth(), picked)),
          );
        }
      }
    }
  } else {
    return [first];
  }
  return dates;
}

/** Splits one occurrence into the local days it covers. */
function datesCovered(
  uid: string,
  title: string,
  location: string,
  start: Date,
  end: Date,
): OutsideEvent[] {
  const out: OutsideEvent[] = [];
  const firstDate = toLocalDate(start);
  const lastDate = toLocalDate(
    new Date(Math.max(end.getTime(), start.getTime())),
  );
  for (
    let date = firstDate, step = 0;
    date <= lastDate && step < 60;
    date = addDays(date, 1), step++
  ) {
    const from =
      date === firstDate ? start.getHours() * 60 + start.getMinutes() : 0;
    const to =
      date === lastDate ? end.getHours() * 60 + end.getMinutes() : 1440;
    if (date !== firstDate && to === 0) continue;
    out.push({
      id: `${uid}:${date}:${from}`,
      title,
      date,
      startMinute: from,
      // A moment with no length still shows, as a quarter of an hour.
      endMinute: to > from ? to : Math.min(1440, from + 15),
      location,
    });
  }
  return out;
}

/**
 * The dates of a calendar's events between `from` and `to` (inclusive,
 * YYYY-MM-DD, local), earliest first.
 */
export function readCalendar(
  text: string,
  from: string,
  to: string,
): OutsideEvent[] {
  const raw = readEvents(text);
  // A changed date of a series replaces that date of the series.
  const replaced = new Map<string, Set<string>>();
  for (const event of raw) {
    if (event.recurrenceId) {
      const dates = replaced.get(event.uid) ?? new Set<string>();
      dates.add(event.recurrenceId);
      replaced.set(event.uid, dates);
    }
  }

  const found: OutsideEvent[] = [];
  // Look a little earlier, so an event that began before `from` and runs
  // into it is kept.
  const last = to;
  for (const event of raw) {
    if (event.cancelled) continue;
    const skip = event.recurrenceId
      ? new Set<string>()
      : new Set([...event.exdates, ...(replaced.get(event.uid) ?? [])]);
    const starts = event.recurrenceId
      ? [dateKey(event.start.wall)]
      : seriesDates(event, last).filter((date) => !skip.has(date));

    for (const date of starts) {
      if (found.length >= MAX_DATES) break;
      const [year, month, day] = date.split("-").map(Number) as [
        number,
        number,
        number,
      ];
      if (event.start.allDay) {
        const length = event.end
          ? Math.max(
              1,
              Math.round(
                (Date.UTC(
                  event.end.wall.year,
                  event.end.wall.month - 1,
                  event.end.wall.day,
                ) -
                  Date.UTC(
                    event.start.wall.year,
                    event.start.wall.month - 1,
                    event.start.wall.day,
                  )) /
                  86_400_000,
              ),
            )
          : Math.max(1, Math.round((event.duration ?? 1440) / 1440));
        for (let index = 0; index < Math.min(length, 60); index++) {
          const each = addDays(date, index);
          if (each < from || each > to) continue;
          found.push({
            id: `${event.uid}:${each}`,
            title: event.title,
            date: each,
            startMinute: null,
            endMinute: null,
            location: event.location,
          });
        }
        continue;
      }
      const zone = event.start.zone;
      const start = momentOf({ ...event.start.wall, year, month, day }, zone);
      let minutes: number;
      if (event.end && !event.end.allDay) {
        minutes =
          (momentOf(event.end.wall, event.end.zone).getTime() -
            momentOf(event.start.wall, zone).getTime()) /
          60_000;
      } else {
        minutes = event.duration ?? 0;
      }
      const end = new Date(start.getTime() + Math.max(0, minutes) * 60_000);
      for (const piece of datesCovered(
        event.uid,
        event.title,
        event.location,
        start,
        end,
      )) {
        if (piece.date >= from && piece.date <= to) found.push(piece);
      }
    }
  }
  return found.sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      (a.startMinute ?? -1) - (b.startMinute ?? -1) ||
      a.title.localeCompare(b.title),
  );
}

/** The window of dates kept from a calendar around today. */
export function calendarWindow(
  today: string,
  before: number,
  after: number,
): { from: string; to: string } {
  return { from: addDays(today, -before), to: addDays(today, after) };
}
