import { addDays, formatLocalDate, toLocalDate } from "./dates";
import { type CalendarEvent, eventOccursOn, occurrenceOn } from "./events";
import type { Exam } from "./exams";
import type { Task } from "./tasks";
import { minutesToTime } from "./timetables";

// Reminders: a notification some minutes before an event, a task that is
// due or an exam. Each item says how long before (`reminder`, in minutes,
// or null for none); the times are local clock times, like every date in
// ATLAS. A task or exam with no time, and an all-day event, count from
// 09:00 on their day.

/** The choices offered for a reminder, in minutes before; null is none. */
export const REMINDER_CHOICES = [
  null,
  0,
  5,
  10,
  15,
  30,
  60,
  120,
  1440,
  2880,
] as const;

/** The longest a reminder can come before what it is for. */
export const REMINDER_MAX_MINUTES = 2880;

/** When the day starts, for things that have a date but no time. */
export const DAY_START_MINUTE = 9 * 60;

/** "15 minutes before", "At the time", "1 day before". */
export function describeReminder(minutes: number | null | undefined): string {
  if (minutes === null || minutes === undefined) return "None";
  if (minutes === 0) return "At the time";
  if (minutes % 1440 === 0) {
    const days = minutes / 1440;
    return `${days} ${days === 1 ? "day" : "days"} before`;
  }
  if (minutes % 60 === 0) {
    const hours = minutes / 60;
    return `${hours} ${hours === 1 ? "hour" : "hours"} before`;
  }
  return `${minutes} minutes before`;
}

/** A notification that is due. */
export interface Reminder {
  /**
   * Names this reminder for one occurrence and one setting, so it is sent
   * once: changing the setting makes a new one.
   */
  key: string;
  /** When it is due. */
  at: Date;
  title: string;
  body: string;
}

export interface ReminderSources {
  events: CalendarEvent[];
  tasks: Task[];
  exams: Exam[];
}

/** A local date and minute of the day as a moment. */
function momentOf(date: string, minute: number): Date {
  const [year, month, day] = date.split("-").map(Number) as [
    number,
    number,
    number,
  ];
  return new Date(year, month - 1, day, Math.floor(minute / 60), minute % 60);
}

function inWords(minutes: number): string {
  if (minutes === 0) return "now";
  return `in ${describeReminder(minutes).replace(/ before$/, "")}`;
}

/**
 * The reminders due after `from` and up to `to`, earliest first. Finished
 * tasks have none, and each date of a repeating event has its own.
 */
export function remindersBetween(
  { events, tasks, exams }: ReminderSources,
  from: Date,
  to: Date,
): Reminder[] {
  const found: Reminder[] = [];
  const inWindow = (at: Date) => at > from && at <= to;
  const today = toLocalDate(to);
  // A reminder can come up to two days before, so look that far ahead.
  const first = toLocalDate(from);
  const last = addDays(toLocalDate(to), 3);
  const dates: string[] = [];
  for (let date = first; date <= last; date = addDays(date, 1)) {
    dates.push(date);
  }

  for (const series of events) {
    const minutes = series.reminder;
    if (minutes === null || minutes === undefined) continue;
    for (const date of dates) {
      if (!eventOccursOn(series, date)) continue;
      const event = occurrenceOn(series, date);
      const start = event.startMinute ?? DAY_START_MINUTE;
      const at = new Date(momentOf(date, start).getTime() - minutes * 60_000);
      if (!inWindow(at)) continue;
      found.push({
        key: `event:${event.id}:${date}:${minutes}`,
        at,
        title: event.title,
        body: [
          event.startMinute === null
            ? `All day, ${formatLocalDate(date, today)}`
            : `${minutes >= 1440 ? `${formatLocalDate(date, today)}, ` : ""}${minutesToTime(start)}–${minutesToTime(event.endMinute ?? start)}, ${inWords(minutes)}`,
          event.location,
        ]
          .filter(Boolean)
          .join(" · "),
      });
    }
  }

  for (const task of tasks) {
    const minutes = task.reminder;
    if (
      minutes === null ||
      minutes === undefined ||
      task.dueDate === null ||
      task.status === "done"
    ) {
      continue;
    }
    const due = task.dueTime
      ? Number(task.dueTime.slice(0, 2)) * 60 + Number(task.dueTime.slice(3))
      : DAY_START_MINUTE;
    const at = new Date(
      momentOf(task.dueDate, due).getTime() - minutes * 60_000,
    );
    if (!inWindow(at)) continue;
    found.push({
      key: `task:${task.id}:${task.dueDate}:${minutes}`,
      at,
      title: task.title,
      body: task.dueTime
        ? `Due ${formatLocalDate(task.dueDate, today)} at ${task.dueTime}`
        : `Due ${formatLocalDate(task.dueDate, today)}`,
    });
  }

  for (const exam of exams) {
    const minutes = exam.reminder;
    if (minutes === null || minutes === undefined) continue;
    const start = exam.time
      ? Number(exam.time.slice(0, 2)) * 60 + Number(exam.time.slice(3))
      : DAY_START_MINUTE;
    const at = new Date(
      momentOf(exam.date, start).getTime() - minutes * 60_000,
    );
    if (!inWindow(at)) continue;
    found.push({
      key: `exam:${exam.id}:${exam.date}:${minutes}`,
      at,
      title: `Exam: ${exam.subject}`,
      body: [
        `${formatLocalDate(exam.date, today)}${exam.time ? ` at ${exam.time}` : ""}`,
        exam.location,
      ]
        .filter(Boolean)
        .join(" · "),
    });
  }

  return found.sort((a, b) => a.at.getTime() - b.at.getTime());
}

/** How ATLAS reaches the device's notifications. */
export interface NotificationAccess {
  /** Whether notifications may be shown: "unknown" until the person is asked. */
  permission(): Promise<"granted" | "denied" | "unknown">;
  /** Asks the person to allow notifications; resolves to the answer. */
  request(): Promise<"granted" | "denied" | "unknown">;
  send(notification: { title: string; body: string }): Promise<void>;
}

export interface RemindersData {
  /** Of the given reminder keys, those not yet sent. */
  unsentReminders(keys: string[]): Promise<string[]>;
  /** Records reminders as sent, so they are never sent again. */
  markRemindersSent(keys: string[]): Promise<void>;
}
