import { describe, expect, test } from "vitest";
import {
  type CalendarEvent,
  eventOccursOn,
  lastOccurrence,
  nextOccurrence,
  occurrenceOn,
  upcomingEvents,
  validateEvent,
} from "./events";

const draft = {
  title: " Dentist ",
  date: "2026-11-20",
  startMinute: 600,
  endMinute: 645,
  location: "",
  notes: "",
  color: "rose" as const,
};

test("accepts a timed event and trims its title", () => {
  expect(validateEvent(draft)).toEqual({
    ok: true,
    value: { ...draft, title: "Dentist" },
  });
});

test("accepts an event with no times, which takes the whole day", () => {
  expect(
    validateEvent({ ...draft, startMinute: null, endMinute: null }).ok,
  ).toBe(true);
});

test.each([
  [{ title: "  " }, "Give the event a title."],
  [{ date: "" }, "Pick the date of the event."],
  [{ endMinute: null }, "Give both a start and an end time, or neither."],
  [{ startMinute: null }, "Give both a start and an end time, or neither."],
  [{ endMinute: 600 }, "The end must be after the start."],
])("refuses %o", (change, message) => {
  expect(validateEvent({ ...draft, ...change })).toEqual({
    ok: false,
    message,
  });
});

test("upcomingEvents drops past events and runs soonest first", () => {
  const on = (title: string, date: string, startMinute: number | null) => ({
    ...draft,
    id: title,
    title,
    date,
    startMinute,
    endMinute: startMinute === null ? null : startMinute + 60,
    createdAt: "2026-11-01T00:00:00.000Z",
  });

  expect(
    upcomingEvents(
      [
        on("Later", "2026-11-20", 600),
        on("Afternoon", "2026-11-13", 840),
        on("Gone", "2026-11-12", 600),
        on("Whole day", "2026-11-13", null),
        on("Morning", "2026-11-13", 540),
      ],
      "2026-11-13",
    ).map((event) => event.title),
  ).toEqual(["Whole day", "Morning", "Afternoon", "Later"]);
});

describe("repeating events", () => {
  const rule = {
    frequency: "weekly" as const,
    interval: 1,
    weekdays: [],
    until: "2026-11-30",
    skipped: ["2026-11-16"],
  };
  const weekly: CalendarEvent = {
    id: "seminar",
    title: "Seminar",
    date: "2026-11-09",
    startMinute: 600,
    endMinute: 660,
    location: "",
    notes: "",
    color: "blue",
    createdAt: "2026-11-01T10:00:00.000Z",
    repeat: {
      frequency: "weekly",
      interval: 1,
      weekdays: [],
      until: "2026-11-30",
      skipped: ["2026-11-16"],
    },
  };

  test("occur on each date of the rule, except the skipped ones", () => {
    expect(eventOccursOn(weekly, "2026-11-09")).toBe(true);
    expect(eventOccursOn(weekly, "2026-11-16")).toBe(false);
    expect(eventOccursOn(weekly, "2026-11-23")).toBe(true);
    expect(eventOccursOn(weekly, "2026-12-07")).toBe(false);
    expect(occurrenceOn(weekly, "2026-11-23")).toMatchObject({
      id: "seminar",
      date: "2026-11-23",
    });
  });

  test("their next occurrence skips what was skipped", () => {
    expect(nextOccurrence(weekly, "2026-11-10")?.date).toBe("2026-11-23");
    expect(nextOccurrence(weekly, "2026-12-01")).toBeUndefined();
  });

  test("their last occurrence is the last one left, or none when they go on forever", () => {
    expect(lastOccurrence(weekly)?.date).toBe("2026-11-30");
    expect(
      lastOccurrence({
        ...weekly,
        repeat: { ...rule, skipped: ["2026-11-30", "2026-11-23"] },
      })?.date,
    ).toBe("2026-11-16");
    expect(
      lastOccurrence({ ...weekly, repeat: { ...rule, until: null } }),
    ).toBeUndefined();
  });

  test("appear once among upcoming events, at their next occurrence", () => {
    expect(
      upcomingEvents([weekly], "2026-11-17").map((event) => event.date),
    ).toEqual(["2026-11-23"]);
  });

  test("must not end before they start", () => {
    expect(
      validateEvent({
        ...weekly,
        repeat: { ...rule, until: "2026-11-01" },
      }),
    ).toEqual({
      ok: false,
      message: "The repeat must end on or after the event's date.",
    });
  });
});
