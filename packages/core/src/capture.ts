import { addDays, formatLocalDate, parseLocalDate, toLocalDate } from "./dates";
import type { CalendarEventDraft } from "./events";
import { PRIORITY_LABELS, type TaskDraft, type TaskPriority } from "./tasks";
import { minutesToTime } from "./timetables";

// Quick capture (roadmap step 8): one line in plain English, such as
// "dentist next Tuesday 3pm" or "essay due friday !high", read into a task
// or an event. It is read here, on the device, with fixed rules: instant,
// offline, and shown to the person before anything is added. Dates are
// local and day-first ("12/3" is 12 March), like the rest of ATLAS.

export type CaptureKind = "task" | "event";

export interface Capture {
  /** An event when it has a time, unless it says "due" or "by". */
  kind: CaptureKind;
  title: string;
  /** YYYY-MM-DD, or null when no date was given. */
  date: string | null;
  /** The event's start, or the task's due time; minutes after midnight. */
  startMinute: number | null;
  /** Only for an event with a start. */
  endMinute: number | null;
  priority: TaskPriority;
}

/** How long an event lasts when the line does not say. */
export const CAPTURE_EVENT_MINUTES = 60;

const WEEKDAYS: Array<[RegExp, number]> = [
  [/^sun/, 0],
  [/^mon/, 1],
  [/^tue/, 2],
  [/^wed/, 3],
  [/^thu/, 4],
  [/^fri/, 5],
  [/^sat/, 6],
];
const WEEKDAY =
  "mon(?:day)?|tue(?:s|sday)?|wed(?:nesday)?|thu(?:r|rs|rsday)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?";
const MONTH =
  "jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?";
const MONTHS = [
  "jan",
  "feb",
  "mar",
  "apr",
  "may",
  "jun",
  "jul",
  "aug",
  "sep",
  "oct",
  "nov",
  "dec",
];
/** Words that lead into a date or time, taken away with it. */
const LEAD = "((?:(?:due|by|on|at|this|next|from|until)\\s+)*)";
const CLOCK = "\\d{1,2}(?:[:.]\\d{2})?\\s*(?:am|pm)|\\d{1,2}[:h]\\d{2}|noon";
const NUMBERS: Record<string, number> = {
  a: 1,
  an: 1,
  one: 1,
  two: 2,
  three: 3,
};

/** A clock time as minutes after midnight, or null if it is not one. */
function clockOf(text: string, meridiem?: string): number | null {
  const value = text.trim().toLowerCase();
  if (value === "noon") return 12 * 60;
  const match = /^(\d{1,2})(?:[:.h](\d{2}))?\s*(am|pm)?$/.exec(value);
  if (!match) return null;
  let hours = Number(match[1]);
  const minutes = Number(match[2] ?? 0);
  const half = match[3] ?? meridiem;
  if (half) {
    if (hours < 1 || hours > 12) return null;
    if (half === "pm" && hours < 12) hours += 12;
    if (half === "am" && hours === 12) hours = 0;
  }
  if (hours > 23 || minutes > 59) return null;
  return hours * 60 + minutes;
}

function meridiemOf(text: string): string | undefined {
  return /(am|pm)\s*$/i.exec(text)?.[1]?.toLowerCase();
}

/** A day and month, this year or, if that has passed, next year. */
function dayInYear(
  day: number,
  month: number,
  today: string,
  year?: number,
): string | null {
  const thisYear = Number(today.slice(0, 4));
  const pick = (y: number) => {
    const date = new Date(y, month - 1, day);
    return date.getMonth() === month - 1 ? toLocalDate(date) : null;
  };
  if (year !== undefined) return pick(year < 100 ? 2000 + year : year);
  const candidate = pick(thisYear);
  if (candidate === null) return pick(thisYear + 1);
  return candidate < today ? pick(thisYear + 1) : candidate;
}

/** Reads a line of quick capture. `now` decides "today" and past times. */
export function parseCapture(line: string, now: Date): Capture {
  const today = toLocalDate(now);
  let rest = ` ${line} `;
  let due = false;

  /** Finds the first match, takes it out of the line and hands it over. */
  function take(pattern: string): RegExpExecArray | null {
    const match = new RegExp(
      `(?<=\\s|^|,)${pattern}(?=\\s|$|[,.;!?])`,
      "i",
    ).exec(rest);
    if (!match) return null;
    if (/\b(due|by)\b/i.test(match[1] ?? "")) due = true;
    rest = `${rest.slice(0, match.index)} ${rest.slice(match.index + match[0].length)}`;
    return match;
  }

  let priority: TaskPriority = "none";
  const bang = take("()!(high|h|medium|med|m|low|l)?");
  if (bang) {
    const level = (bang[2] ?? "high").toLowerCase();
    priority = level.startsWith("h")
      ? "high"
      : level.startsWith("m")
        ? "medium"
        : "low";
  }

  // When: the date.
  let date: string | null = null;
  const iso = take(`${LEAD}(\\d{4})-(\\d{2})-(\\d{2})`);
  if (iso) {
    date = dayInYear(Number(iso[4]), Number(iso[3]), today, Number(iso[2]));
  }

  // When: the time, as a range, a start with a length, or a start.
  let startMinute: number | null = null;
  let endMinute: number | null = null;
  const range = take(
    `${LEAD}(\\d{1,2}(?:[:.]\\d{2})?(?:\\s*(?:am|pm))?|noon)\\s*(?:-|–|to|until)\\s*(${CLOCK})`,
  );
  if (range) {
    const end = clockOf(range[3] ?? "");
    let start = clockOf(range[2] ?? "");
    const inherited = meridiemOf(range[3] ?? "");
    if (!meridiemOf(range[2] ?? "") && inherited && end !== null) {
      // "3-4pm" is 15:00 to 16:00; "11-1pm" is 11:00 to 13:00.
      start = clockOf(range[2] ?? "", inherited);
      if (start !== null && start >= end) start = clockOf(range[2] ?? "", "am");
    }
    if (start !== null && end !== null && end > start) {
      startMinute = start;
      endMinute = end;
    }
  }
  if (startMinute === null) {
    const single = take(`${LEAD}(${CLOCK})`);
    const bare = single ? null : take("((?:(?:due|by)\\s+)*at\\s+)(\\d{1,2})");
    if (single) startMinute = clockOf(single[2] ?? "");
    if (bare) {
      // "at 3" means the afternoon; "at 9" the morning.
      const hours = Number(bare[2]);
      if (hours <= 23)
        startMinute = (hours >= 1 && hours <= 7 ? hours + 12 : hours) * 60;
    }
  }
  const length = take(
    "()for\\s+(\\d+(?:\\.\\d+)?)\\s*(h|hrs?|hours?|m|mins?|minutes?)",
  );
  if (length && startMinute !== null && endMinute === null) {
    const amount = Number(length[2]);
    const minutes = /^h/i.test(length[3] ?? "") ? amount * 60 : amount;
    endMinute = Math.min(1440, startMinute + Math.max(5, Math.round(minutes)));
  }

  if (date === null) {
    const relative = take(
      `${LEAD}((?:the\\s+)?day\\s+after\\s+tomorrow|tomorrow|tmrw?|today|tonight)`,
    );
    if (relative) {
      const word = (relative[2] ?? "").toLowerCase();
      date = addDays(
        today,
        word.includes("after")
          ? 2
          : word.startsWith("t") && word !== "today" && word !== "tonight"
            ? 1
            : 0,
      );
    }
  }
  if (date === null) {
    const inSome = take(
      `${LEAD}in\\s+(\\d+|an?|one|two|three)\\s+(days?|weeks?)`,
    );
    if (inSome) {
      const word = (inSome[2] ?? "").toLowerCase();
      const amount = NUMBERS[word] ?? Number(word);
      date = addDays(today, /^w/i.test(inSome[3] ?? "") ? amount * 7 : amount);
    }
  }
  if (date === null && take(`${LEAD}next\\s+week`)) {
    const weekday = parseLocalDate(today).getDay();
    date = addDays(today, (8 - weekday) % 7 || 7);
  }
  if (date === null) {
    const numeric = take(`${LEAD}(\\d{1,2})\\/(\\d{1,2})(?:\\/(\\d{2,4}))?`);
    if (numeric) {
      date = dayInYear(
        Number(numeric[2]),
        Number(numeric[3]),
        today,
        numeric[4] ? Number(numeric[4]) : undefined,
      );
    }
  }
  if (date === null) {
    const dayMonth = take(
      `${LEAD}(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?(${MONTH})`,
    );
    const monthDay = dayMonth
      ? null
      : take(`${LEAD}(${MONTH})\\s+(\\d{1,2})(?:st|nd|rd|th)?`);
    const found = dayMonth
      ? { day: dayMonth[2], month: dayMonth[3] }
      : monthDay
        ? { day: monthDay[3], month: monthDay[2] }
        : undefined;
    if (found) {
      const month =
        MONTHS.indexOf((found.month ?? "").slice(0, 3).toLowerCase()) + 1;
      date = dayInYear(Number(found.day), month, today);
    }
  }
  if (date === null) {
    const named = take(`${LEAD}(${WEEKDAY})`);
    if (named) {
      const name = (named[2] ?? "").toLowerCase();
      const target = WEEKDAYS.find(([pattern]) => pattern.test(name))?.[1] ?? 0;
      const weekday = parseLocalDate(today).getDay();
      // The coming one: on a Tuesday, "tuesday" is a week away.
      date = addDays(today, (target - weekday + 7) % 7 || 7);
    }
  }

  if (startMinute !== null && date === null) {
    // A time with no day is today, or tomorrow once it has passed.
    const minuteNow = now.getHours() * 60 + now.getMinutes();
    date = startMinute > minuteNow ? today : addDays(today, 1);
  }
  const kind: CaptureKind = startMinute !== null && !due ? "event" : "task";
  if (kind === "event" && startMinute !== null && endMinute === null) {
    endMinute = Math.min(1440, startMinute + CAPTURE_EVENT_MINUTES);
  }

  const title = rest
    .replace(/\s+/g, " ")
    .replace(/^[\s,;:–-]+|[\s,;:–-]+$/g, "")
    .replace(/(?:\s+(?:at|on|by|due|for|from|this|next))+$/i, "")
    .trim();
  return {
    kind,
    title,
    date,
    startMinute,
    endMinute: kind === "event" ? endMinute : null,
    priority,
  };
}

/** The capture as the other kind: the person can switch what it becomes. */
export function switchCapture(capture: Capture, kind: CaptureKind): Capture {
  if (kind === capture.kind) return capture;
  if (kind === "task") return { ...capture, kind, endMinute: null };
  return {
    ...capture,
    kind,
    endMinute:
      capture.startMinute === null
        ? null
        : Math.min(1440, capture.startMinute + CAPTURE_EVENT_MINUTES),
  };
}

/** "Tue 8 Dec, 15:00–16:00" or "Due Fri 11 Dec at 17:00 · High priority". */
export function describeCapture(capture: Capture, today: string): string {
  const parts: string[] = [];
  const day = capture.date ? formatLocalDate(capture.date, today) : null;
  if (capture.kind === "event") {
    const on = day ?? formatLocalDate(today, today);
    parts.push(
      capture.startMinute === null
        ? `${on}, all day`
        : `${on}, ${minutesToTime(capture.startMinute)}–${minutesToTime(capture.endMinute ?? capture.startMinute)}`,
    );
  } else {
    parts.push(
      day
        ? `Due ${day}${capture.startMinute === null ? "" : ` at ${minutesToTime(capture.startMinute)}`}`
        : "No due date",
    );
    if (capture.priority !== "none")
      parts.push(`${PRIORITY_LABELS[capture.priority]} priority`);
  }
  return parts.join(" · ");
}

/** The task a capture adds, before it is checked. */
export function captureTask(capture: Capture): TaskDraft {
  return {
    title: capture.title,
    notes: "",
    priority: capture.priority,
    dueDate: capture.date,
    dueTime:
      capture.date && capture.startMinute !== null
        ? minutesToTime(capture.startMinute)
        : null,
    projectId: null,
    examId: null,
    parentId: null,
  };
}

/** The event a capture adds, before it is checked; it needs a date. */
export function captureEvent(
  capture: Capture,
  today: string,
): CalendarEventDraft {
  return {
    title: capture.title,
    date: capture.date ?? today,
    startMinute: capture.startMinute,
    endMinute: capture.startMinute === null ? null : capture.endMinute,
    location: "",
    notes: "",
    color: "blue",
  };
}
