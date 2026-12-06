import { expect, test } from "vitest";
import type { CalendarEvent } from "./events";
import type { Exam } from "./exams";
import { describeReminder, remindersBetween } from "./reminders";
import { EMPTY_TASK_DRAFT, type Task } from "./tasks";

const event = (extra: Partial<CalendarEvent>): CalendarEvent => ({
  id: "e1",
  title: "Dentist",
  date: "2026-11-13",
  startMinute: 600,
  endMinute: 630,
  location: "Clinic",
  notes: "",
  color: "blue",
  createdAt: "2026-11-01T10:00:00.000Z",
  ...extra,
});
const task = (extra: Partial<Task>): Task => ({
  ...EMPTY_TASK_DRAFT,
  id: "t1",
  title: "Pay rent",
  status: "todo",
  completedAt: null,
  createdAt: "2026-11-01T10:00:00.000Z",
  ...extra,
});
const exam = (extra: Partial<Exam>): Exam => ({
  id: "x1",
  subject: "Statistics",
  date: "2026-11-14",
  time: "14:00",
  location: "Hall A",
  notes: "",
  createdAt: "2026-11-01T10:00:00.000Z",
  ...extra,
});
const at = (hour: number, minute = 0, day = 13) =>
  new Date(2026, 10, day, hour, minute);
const sources = (extra: Partial<Parameters<typeof remindersBetween>[0]>) => ({
  events: [],
  tasks: [],
  exams: [],
  ...extra,
});

test("an event is reminded the given minutes before it starts", () => {
  const found = remindersBetween(
    sources({ events: [event({ reminder: 15 })] }),
    at(9, 40),
    at(9, 46),
  );
  expect(found).toEqual([
    {
      key: "event:e1:2026-11-13:15",
      at: at(9, 45),
      title: "Dentist",
      body: "10:00–10:30, in 15 minutes · Clinic",
    },
  ]);
  // Not again in the next window, and not with no reminder.
  expect(
    remindersBetween(
      sources({ events: [event({ reminder: 15 })] }),
      at(9, 46),
      at(9, 50),
    ),
  ).toEqual([]);
  expect(
    remindersBetween(sources({ events: [event({})] }), at(9, 40), at(9, 46)),
  ).toEqual([]);
});

test("each date of a repeating event has its own reminder", () => {
  const weekly = event({
    reminder: 0,
    repeat: {
      frequency: "weekly",
      interval: 1,
      weekdays: [],
      until: null,
      skipped: [],
    },
  });
  const found = remindersBetween(
    sources({ events: [weekly] }),
    at(0, 0, 13),
    at(23, 0, 27),
  );
  expect(found.map((reminder) => reminder.key)).toEqual([
    "event:e1:2026-11-13:0",
    "event:e1:2026-11-20:0",
    "event:e1:2026-11-27:0",
  ]);
});

test("a task without a time, and an all-day event, count from 09:00", () => {
  const found = remindersBetween(
    sources({
      tasks: [task({ dueDate: "2026-11-14", reminder: 1440 })],
      events: [event({ startMinute: null, endMinute: null, reminder: 60 })],
    }),
    at(7, 0),
    at(10, 0),
  );
  expect(found.map((reminder) => [reminder.title, reminder.at])).toEqual([
    ["Dentist", at(8, 0)],
    ["Pay rent", at(9, 0)],
  ]);
});

test("a finished task has no reminder; an exam has one with its time and place", () => {
  const found = remindersBetween(
    sources({
      tasks: [
        task({
          dueDate: "2026-11-13",
          dueTime: "18:00",
          reminder: 0,
          status: "done",
        }),
      ],
      exams: [exam({ reminder: 1440 })],
    }),
    at(13, 0),
    at(18, 0),
  );
  expect(found).toMatchObject([{ title: "Exam: Statistics", at: at(14, 0) }]);
  expect(found[0]?.body).toMatch(/at 14:00 · Hall A$/);
});

test("reminders are described in words", () => {
  expect(describeReminder(null)).toBe("None");
  expect(describeReminder(0)).toBe("At the time");
  expect(describeReminder(15)).toBe("15 minutes before");
  expect(describeReminder(120)).toBe("2 hours before");
  expect(describeReminder(1440)).toBe("1 day before");
});
