import { describe, expect, test } from "vitest";
import {
  captureEvent,
  captureTask,
  describeCapture,
  parseCapture,
  switchCapture,
} from "./capture";

// Friday 13 November 2026, 11:30.
const now = new Date(2026, 10, 13, 11, 30);
const read = (line: string) => parseCapture(line, now);

describe("reading a line", () => {
  test.each([
    // A time makes it an event, an hour long unless it says.
    ["dentist next Tuesday 3pm", "event", "dentist", "2026-11-17", 900, 960],
    ["Dentist on tuesday at 3pm", "event", "Dentist", "2026-11-17", 900, 960],
    ["call mum tomorrow 18:30", "event", "call mum", "2026-11-14", 1110, 1170],
    ["gym 7-8:30pm", "event", "gym", "2026-11-13", 1140, 1230],
    ["meeting 11-1pm thursday", "event", "meeting", "2026-11-19", 660, 780],
    [
      "lunch with Ana at noon",
      "event",
      "lunch with Ana",
      "2026-11-13",
      720,
      780,
    ],
    ["standup 9am for 15 min", "event", "standup", "2026-11-14", 540, 555],
    [
      "Study group 12 Dec 14:00 for 2h",
      "event",
      "Study group",
      "2026-12-12",
      840,
      960,
    ],
    ["coffee at 4", "event", "coffee", "2026-11-13", 960, 1020],
    ["flight 2027-01-05 at 06:15", "event", "flight", "2027-01-05", 375, 435],
    // A date alone, or "due"/"by", makes it a task.
    ["essay due friday 5pm", "task", "essay", "2026-11-20", 1020, null],
    [
      "submit report by 1/12",
      "task",
      "submit report",
      "2026-12-01",
      null,
      null,
    ],
    ["buy milk today", "task", "buy milk", "2026-11-13", null, null],
    [
      "Read chapter 3 in 2 days",
      "task",
      "Read chapter 3",
      "2026-11-15",
      null,
      null,
    ],
    [
      "revise for exam next week",
      "task",
      "revise for exam",
      "2026-11-16",
      null,
      null,
    ],
    [
      "pay rent on the day after tomorrow",
      "task",
      "pay rent",
      "2026-11-15",
      null,
      null,
    ],
    [
      "renew passport march 3rd",
      "task",
      "renew passport",
      "2027-03-03",
      null,
      null,
    ],
    ["water plants", "task", "water plants", null, null, null],
  ])("%s", (line, kind, title, date, startMinute, endMinute) => {
    expect(read(line)).toMatchObject({
      kind,
      title,
      date,
      startMinute,
      endMinute,
    });
  });

  test("an exclamation mark sets the priority", () => {
    expect(read("essay due friday !high")).toMatchObject({
      title: "essay",
      priority: "high",
    });
    expect(read("tidy desk !")).toMatchObject({
      title: "tidy desk",
      priority: "high",
    });
    expect(read("emails !low")).toMatchObject({
      title: "emails",
      priority: "low",
    });
    expect(read("water plants").priority).toBe("none");
  });

  test("a time that has passed today is tomorrow's", () => {
    expect(read("run 7am")).toMatchObject({
      date: "2026-11-14",
      startMinute: 420,
    });
  });

  test("on a Friday, friday is next week's", () => {
    expect(read("drinks friday").date).toBe("2026-11-20");
  });

  test("numbers in a title stay in it", () => {
    expect(read("Read chapters 3-4").title).toBe("Read chapters 3-4");
  });
});

describe("what it becomes", () => {
  test("is described before it is added", () => {
    expect(
      describeCapture(read("dentist next Tuesday 3pm"), "2026-11-13"),
    ).toBe("Tue 17 Nov, 15:00–16:00");
    expect(
      describeCapture(read("essay due friday 5pm !high"), "2026-11-13"),
    ).toBe("Due Fri 20 Nov at 17:00 · High priority");
    expect(describeCapture(read("water plants"), "2026-11-13")).toBe(
      "No due date",
    );
  });

  test("can be switched between a task and an event", () => {
    const event = read("dentist tuesday 3pm");
    const task = switchCapture(event, "task");
    expect(task).toMatchObject({
      kind: "task",
      startMinute: 900,
      endMinute: null,
    });
    expect(switchCapture(task, "event")).toEqual(event);
    expect(
      describeCapture(
        switchCapture(read("party saturday"), "event"),
        "2026-11-13",
      ),
    ).toBe("Sat 14 Nov, all day");
  });

  test("makes a task or an event draft", () => {
    expect(captureTask(read("essay due friday 5pm !high"))).toMatchObject({
      title: "essay",
      dueDate: "2026-11-20",
      dueTime: "17:00",
      priority: "high",
    });
    expect(
      captureEvent(read("dentist tuesday 3pm"), "2026-11-13"),
    ).toMatchObject({
      title: "dentist",
      date: "2026-11-17",
      startMinute: 900,
      endMinute: 960,
    });
  });
});
