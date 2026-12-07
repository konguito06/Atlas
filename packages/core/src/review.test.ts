import { describe, expect, test } from "vitest";
import type { CalendarEvent } from "./events";
import type { Habit } from "./habits";
import { previousWeek, type ReviewSources, weekReview } from "./review";
import { EMPTY_TASK_DRAFT, type Task } from "./tasks";
import { describeMinutes } from "./today";

// Friday 13 November 2026: the week runs Monday 9 to Sunday 15.
const today = "2026-11-13";

const task = (id: string, extra: Partial<Task> = {}): Task => ({
  ...EMPTY_TASK_DRAFT,
  id,
  title: id,
  status: "todo",
  completedAt: null,
  createdAt: "2026-11-01T08:00:00.000Z",
  ...extra,
});
const block = (
  id: string,
  date: string,
  startMinute: number,
  endMinute: number,
  extra: Partial<CalendarEvent> = {},
): CalendarEvent => ({
  id,
  title: id,
  date,
  startMinute,
  endMinute,
  location: "",
  notes: "",
  color: "blue",
  createdAt: "2026-11-01T08:00:00.000Z",
  ...extra,
});
const habit: Habit = {
  id: "h",
  name: "Read",
  days: [1, 2, 3, 4, 5, 6, 7],
  color: "green",
  createdAt: "2026-11-01T08:00:00.000Z",
};

function sources(extra: Partial<ReviewSources> = {}): ReviewSources {
  return {
    timetables: [],
    entries: [],
    events: [],
    exams: [],
    tasks: [],
    projects: [],
    habits: [],
    checks: [],
    journal: [],
    ...extra,
  };
}

describe("a week's review", () => {
  test("adds up the time in blocks by project or subject, up to today", () => {
    const review = weekReview(
      sources({
        projects: [{ id: "p", name: "LBAW", color: "green" }],
        exams: [
          {
            id: "x",
            subject: "Statistics",
            date: "2026-11-20",
            time: null,
            location: "",
            notes: "",
            createdAt: "2026-11-01T08:00:00.000Z",
          },
        ],
        tasks: [
          task("t", { projectId: "p" }),
          task("revise", { examId: "x" }),
          task("loose"),
        ],
        events: [
          block("b1", "2026-11-10", 600, 720, { taskId: "t" }),
          block("b2", "2026-11-12", 900, 960, { taskId: "t" }),
          block("b3", "2026-11-11", 540, 630, { examId: "x" }),
          block("b4", "2026-11-12", 600, 630, { taskId: "revise" }),
          block("b5", "2026-11-13", 600, 645, { taskId: "loose" }),
          block("later", "2026-11-14", 600, 720, { taskId: "t" }),
          block("lastWeek", "2026-11-06", 600, 720, { taskId: "t" }),
          block("dentist", "2026-11-10", 800, 860),
        ],
      }),
      today,
      today,
    );
    expect(review.from).toBe("2026-11-09");
    expect(review.to).toBe("2026-11-15");
    expect(review.time).toEqual([
      { key: "project:p", label: "LBAW", color: "green", minutes: 180 },
      { key: "exam:x", label: "Statistics", color: "violet", minutes: 120 },
      { key: "none", label: "Other tasks", color: "slate", minutes: 45 },
    ]);
    expect(review.blockMinutes).toBe(345);
  });

  test("lists what was finished and what was left, and how habits and moods went", () => {
    const review = weekReview(
      sources({
        tasks: [
          task("essay", {
            status: "done",
            completedAt: "2026-11-11T15:00:00.000Z",
          }),
          task("old", {
            status: "done",
            completedAt: "2026-11-02T15:00:00.000Z",
          }),
          task("email", { dueDate: "2026-11-12" }),
          task("friday", { dueDate: "2026-11-14" }),
          task("sub", { parentId: "essay", dueDate: "2026-11-10" }),
        ],
        habits: [habit],
        checks: [
          { habitId: "h", date: "2026-11-09" },
          { habitId: "h", date: "2026-11-10" },
          { habitId: "h", date: "2026-11-12" },
        ],
        journal: [
          { date: "2026-11-10", mood: 4, text: "", updatedAt: "" },
          { date: "2026-11-12", mood: 2, text: "", updatedAt: "" },
        ],
      }),
      "2026-11-11",
      today,
    );
    expect(review.done.map((each) => each.id)).toEqual(["essay"]);
    expect(review.leftOpen.map((each) => each.id)).toEqual(["email"]);
    // Monday to Thursday are past; today, not yet done, does not count.
    expect(review.habits).toEqual([{ habit, done: 3, due: 4 }]);
    expect(review.moods.map((each) => each.mood)).toEqual([
      null,
      4,
      null,
      2,
      null,
      null,
      null,
    ]);
    expect(review.averageMood).toBe(3);
  });

  test("says time in hours and minutes, and finds the week before", () => {
    expect(describeMinutes(270)).toBe("4 h 30 min");
    expect(describeMinutes(120)).toBe("2 h");
    expect(describeMinutes(45)).toBe("45 min");
    expect(previousWeek("2026-11-13")).toBe("2026-11-02");
  });
});
