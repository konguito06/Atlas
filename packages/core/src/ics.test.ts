import { describe, expect, test } from "vitest";
import { calendarIsStale, syncCalendar } from "./calendar-sync";
import { toLocalDate } from "./dates";
import { readCalendar } from "./ics";

const calendar = (...events: string[]) =>
  ["BEGIN:VCALENDAR", "VERSION:2.0", ...events, "END:VCALENDAR"].join("\r\n");
const event = (...lines: string[]) =>
  ["BEGIN:VEVENT", ...lines, "END:VEVENT"].join("\r\n");

/** Where a UTC moment falls on this device: its date and minute. */
function local(utc: number) {
  const at = new Date(utc);
  return {
    date: toLocalDate(at),
    minute: at.getHours() * 60 + at.getMinutes(),
  };
}

describe("reading a calendar", () => {
  test("a floating time is read as local time, with its title and place", () => {
    const text = calendar(
      event(
        "UID:a",
        "SUMMARY:Dentist\\, check-up",
        "LOCATION:Clinic",
        "DTSTART:20261117T150000",
        "DTEND:20261117T160000",
      ),
    );
    expect(readCalendar(text, "2026-11-01", "2026-11-30")).toEqual([
      {
        id: "a:2026-11-17:900",
        title: "Dentist, check-up",
        date: "2026-11-17",
        startMinute: 900,
        endMinute: 960,
        location: "Clinic",
      },
    ]);
  });

  test("UTC and zoned times are moved to this device's time", () => {
    const text = calendar(
      event(
        "UID:u",
        "SUMMARY:Call",
        "DTSTART:20261117T150000Z",
        "DTEND:20261117T153000Z",
      ),
      event(
        "UID:z",
        "SUMMARY:Standup",
        "DTSTART;TZID=America/New_York:20261117T090000",
        "DTEND;TZID=America/New_York:20261117T091500",
      ),
    );
    const [call, standup] = [
      local(Date.UTC(2026, 10, 17, 15, 0)),
      // New York is five hours behind UTC in November.
      local(Date.UTC(2026, 10, 17, 14, 0)),
    ];
    const read = readCalendar(text, "2026-11-01", "2026-11-30");
    expect(read).toContainEqual(
      expect.objectContaining({
        title: "Call",
        date: call.date,
        startMinute: call.minute,
        endMinute: call.minute + 30,
      }),
    );
    expect(read).toContainEqual(
      expect.objectContaining({
        title: "Standup",
        date: standup.date,
        startMinute: standup.minute,
        endMinute: standup.minute + 15,
      }),
    );
  });

  test("an all-day event covers each of its days, its end excluded", () => {
    const text = calendar(
      event(
        "UID:t",
        "SUMMARY:Trip",
        "DTSTART;VALUE=DATE:20261120",
        "DTEND;VALUE=DATE:20261123",
      ),
    );
    expect(
      readCalendar(text, "2026-11-01", "2026-11-30").map((each) => [
        each.date,
        each.startMinute,
      ]),
    ).toEqual([
      ["2026-11-20", null],
      ["2026-11-21", null],
      ["2026-11-22", null],
    ]);
  });

  test("a timed event past midnight is split across its days", () => {
    const text = calendar(
      event(
        "UID:p",
        "SUMMARY:Party",
        "DTSTART:20261121T220000",
        "DTEND:20261122T020000",
      ),
    );
    expect(
      readCalendar(text, "2026-11-01", "2026-11-30").map((each) => [
        each.date,
        each.startMinute,
        each.endMinute,
      ]),
    ).toEqual([
      ["2026-11-21", 1320, 1440],
      ["2026-11-22", 0, 120],
    ]);
  });

  test("repeats weekly, without its cancelled dates, with a changed date in its place", () => {
    const text = calendar(
      event(
        "UID:w",
        "SUMMARY:Seminar",
        "DTSTART:20261102T140000",
        "DTEND:20261102T150000",
        "RRULE:FREQ=WEEKLY;BYDAY=MO,WE;UNTIL=20261118T235959Z",
        "EXDATE:20261104T140000",
      ),
      event(
        "UID:w",
        "RECURRENCE-ID:20261111T140000",
        "SUMMARY:Seminar (moved)",
        "DTSTART:20261112T160000",
        "DTEND:20261112T170000",
      ),
    );
    expect(
      readCalendar(text, "2026-11-01", "2026-11-30").map(
        (each) => `${each.date} ${each.startMinute} ${each.title}`,
      ),
    ).toEqual([
      "2026-11-02 840 Seminar",
      "2026-11-09 840 Seminar",
      "2026-11-12 960 Seminar (moved)",
      "2026-11-16 840 Seminar",
      "2026-11-18 840 Seminar",
    ]);
  });

  test("repeats daily a number of times, monthly on a weekday, and yearly", () => {
    const daily = calendar(
      event(
        "UID:d",
        "SUMMARY:Pills",
        "DTSTART:20261110T080000",
        "DURATION:PT5M",
        "RRULE:FREQ=DAILY;INTERVAL=2;COUNT=3",
      ),
    );
    expect(
      readCalendar(daily, "2026-11-01", "2026-11-30").map((each) => [
        each.date,
        each.endMinute,
      ]),
    ).toEqual([
      ["2026-11-10", 485],
      ["2026-11-12", 485],
      ["2026-11-14", 485],
    ]);

    const monthly = calendar(
      event(
        "UID:m",
        "SUMMARY:Book club",
        "DTSTART:20261001T190000",
        "DTEND:20261001T200000",
        "RRULE:FREQ=MONTHLY;BYDAY=-1FR",
      ),
    );
    expect(
      readCalendar(monthly, "2026-10-01", "2027-01-31").map(
        (each) => each.date,
      ),
    ).toEqual(["2026-10-30", "2026-11-27", "2026-12-25", "2027-01-29"]);

    const yearly = calendar(
      event(
        "UID:y",
        "SUMMARY:Ana's birthday",
        "DTSTART;VALUE=DATE:20000315",
        "RRULE:FREQ=YEARLY",
      ),
    );
    expect(
      readCalendar(yearly, "2026-11-01", "2027-12-31").map((each) => each.date),
    ).toEqual(["2027-03-15"]);
  });

  test("cancelled events, alarms and broken lines are left out", () => {
    const text = [
      "BEGIN:VCALENDAR",
      event(
        "UID:c",
        "SUMMARY:Cancelled",
        "STATUS:CANCELLED",
        "DTSTART:20261117T100000",
      ),
      event(
        "UID:l",
        "SUMMARY:A very long",
        "  title",
        "DTSTART:20261118T100000",
        "DTEND:20261118T110000",
        "BEGIN:VALARM",
        "TRIGGER:-PT15M",
        "SUMMARY:Alarm",
        "END:VALARM",
      ),
      event("UID:b", "SUMMARY:No start"),
      "END:VCALENDAR",
    ].join("\r\n");
    expect(
      readCalendar(text, "2026-11-01", "2026-11-30").map((each) => each.title),
    ).toEqual(["A very long title"]);
  });
});

describe("downloading a calendar", () => {
  const feed = {
    id: "f",
    name: "Uni",
    url: "https://example.com/uni.ics",
    color: "green" as const,
    events: [],
    syncedAt: null,
    error: null,
    createdAt: "2026-11-01T00:00:00.000Z",
  };
  function recorder() {
    const recorded: unknown[] = [];
    const data = {
      async recordCalendarSync(_id: string, result: unknown) {
        recorded.push(result);
        return feed;
      },
    } as unknown as Parameters<typeof syncCalendar>[0];
    return { data, recorded };
  }
  const now = new Date(2026, 10, 13, 12, 0);

  test("keeps what it reads around today", async () => {
    const { data, recorded } = recorder();
    await syncCalendar(
      data,
      {
        fetch: async () =>
          calendar(
            event(
              "UID:a",
              "SUMMARY:Lecture",
              "DTSTART:20261117T090000",
              "DTEND:20261117T100000",
            ),
            event(
              "UID:old",
              "SUMMARY:Long ago",
              "DTSTART:20200117T090000",
              "DTEND:20200117T100000",
            ),
          ),
      },
      feed,
      now,
    );
    expect(recorded).toEqual([
      {
        syncedAt: now.toISOString(),
        events: [
          expect.objectContaining({ title: "Lecture", date: "2026-11-17" }),
        ],
      },
    ]);
  });

  test("records why a download failed, or what it got instead of a calendar", async () => {
    const { data, recorded } = recorder();
    await syncCalendar(
      data,
      { fetch: () => Promise.reject("The calendar could not be reached.") },
      feed,
      now,
    );
    await syncCalendar(
      data,
      { fetch: async () => "<html>Sign in</html>" },
      feed,
      now,
    );
    expect(recorded).toEqual([
      {
        syncedAt: now.toISOString(),
        error: "The calendar could not be reached.",
      },
      {
        syncedAt: now.toISOString(),
        error: expect.stringContaining("did not lead to a calendar"),
      },
    ]);
  });

  test("is due again after half an hour", () => {
    expect(calendarIsStale(feed, now)).toBe(true);
    const synced = {
      ...feed,
      syncedAt: new Date(2026, 10, 13, 11, 45).toISOString(),
    };
    expect(calendarIsStale(synced, now)).toBe(false);
    expect(calendarIsStale(synced, new Date(2026, 10, 13, 12, 15))).toBe(true);
  });
});
