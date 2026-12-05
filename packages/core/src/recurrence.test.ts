import { describe, expect, test } from "vitest";
import {
  describeRepeat,
  lastRepeat,
  nextRepeat,
  type RepeatRule,
  repeatsOn,
} from "./recurrence";

const rule = (extra: Partial<RepeatRule>): RepeatRule => ({
  frequency: "daily",
  interval: 1,
  weekdays: [],
  until: null,
  ...extra,
});

const datesIn = (
  start: string,
  repeat: RepeatRule,
  from: string,
  days: number,
) => {
  const found: string[] = [];
  let date = from;
  for (let i = 0; i < days; i++) {
    if (repeatsOn(start, repeat, date)) found.push(date);
    const next = new Date(`${date}T12:00:00`);
    next.setDate(next.getDate() + 1);
    date = `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, "0")}-${String(next.getDate()).padStart(2, "0")}`;
  }
  return found;
};

describe("repeating", () => {
  test("every few days, never before the first date", () => {
    expect(
      datesIn("2026-11-10", rule({ interval: 3 }), "2026-11-08", 10),
    ).toEqual(["2026-11-10", "2026-11-13", "2026-11-16"]);
  });

  test("every other week, on chosen weekdays", () => {
    // 2026-11-09 is a Monday.
    expect(
      datesIn(
        "2026-11-09",
        rule({ frequency: "weekly", interval: 2, weekdays: [1, 3] }),
        "2026-11-09",
        21,
      ),
    ).toEqual(["2026-11-09", "2026-11-11", "2026-11-23", "2026-11-25"]);
  });

  test("weekly with no weekdays chosen keeps the first date's weekday", () => {
    expect(
      datesIn("2026-11-12", rule({ frequency: "weekly" }), "2026-11-12", 15),
    ).toEqual(["2026-11-12", "2026-11-19", "2026-11-26"]);
  });

  test("monthly on the 31st falls on the last day of shorter months", () => {
    const monthly = rule({ frequency: "monthly" });
    expect(repeatsOn("2026-01-31", monthly, "2026-02-28")).toBe(true);
    expect(repeatsOn("2026-01-31", monthly, "2026-04-30")).toBe(true);
    expect(repeatsOn("2026-01-31", monthly, "2026-05-31")).toBe(true);
    expect(repeatsOn("2026-01-31", monthly, "2026-05-30")).toBe(false);
  });

  test("yearly on 29 February falls on the 28th in other years", () => {
    const yearly = rule({ frequency: "yearly" });
    expect(repeatsOn("2028-02-29", yearly, "2029-02-28")).toBe(true);
    expect(repeatsOn("2028-02-29", yearly, "2032-02-29")).toBe(true);
  });

  test("stops after its last date", () => {
    const until = rule({ until: "2026-11-12" });
    expect(datesIn("2026-11-10", until, "2026-11-10", 5)).toEqual([
      "2026-11-10",
      "2026-11-11",
      "2026-11-12",
    ]);
    expect(nextRepeat("2026-11-10", until, "2026-11-12")).toBeNull();
  });

  test("the next date comes after the given one", () => {
    const weekly = rule({ frequency: "weekly", weekdays: [2, 5] });
    expect(nextRepeat("2026-11-10", weekly, "2026-11-10")).toBe("2026-11-13");
    expect(nextRepeat("2026-11-10", weekly, "2026-11-01")).toBe("2026-11-10");
  });

  test("the last date is the final one on or before its end, or none for forever", () => {
    expect(
      lastRepeat(
        "2026-11-09",
        rule({ frequency: "weekly", until: "2026-11-29" }),
      ),
    ).toBe("2026-11-23");
    expect(lastRepeat("2026-11-09", rule({}))).toBeNull();
  });

  test("is described in words", () => {
    const today = "2026-11-10";
    expect(describeRepeat("2026-11-10", rule({}), today)).toBe("Every day");
    expect(
      describeRepeat(
        "2026-11-09",
        rule({ frequency: "weekly", interval: 2, weekdays: [1, 3] }),
        today,
      ),
    ).toBe("Every 2 weeks on Mon and Wed");
    expect(
      describeRepeat("2026-11-15", rule({ frequency: "monthly" }), today),
    ).toBe("Every month on the 15th");
    expect(
      describeRepeat("2026-03-03", rule({ frequency: "yearly" }), today),
    ).toBe("Every year on 3 March");
    expect(
      describeRepeat(
        "2026-11-10",
        rule({ interval: 3, until: "2026-12-20" }),
        today,
      ),
    ).toMatch(/^Every 3 days, until /);
  });
});
