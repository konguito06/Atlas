import { describe, expect, test } from "vitest";
import {
  describeMeasure,
  type Goal,
  goalLinkNames,
  goalProgress,
  sortGoals,
  validateGoal,
} from "./goals";
import type { Habit } from "./habits";
import { EMPTY_TASK_DRAFT, type Task } from "./tasks";

const today = "2026-11-13";
const goal = (extra: Partial<Goal> = {}): Goal => ({
  id: "g",
  title: "Pass Statistics",
  notes: "",
  targetDate: null,
  measure: null,
  links: [],
  achievedAt: null,
  createdAt: "2026-11-01T08:00:00.000Z",
  ...extra,
});
const task = (id: string, extra: Partial<Task> = {}): Task => ({
  ...EMPTY_TASK_DRAFT,
  id,
  title: id,
  status: "todo",
  completedAt: null,
  createdAt: "2026-11-01T08:00:00.000Z",
  ...extra,
});
const habit: Habit = {
  id: "h",
  name: "Revise",
  days: [1, 2, 3, 4, 5, 6, 7],
  color: "green",
  createdAt: "2026-11-09T08:00:00.000Z",
};

describe("goals", () => {
  test("are checked before they are kept", () => {
    expect(
      validateGoal({ title: "", notes: "", targetDate: null, measure: null }),
    ).toMatchObject({ ok: false, message: "Give the goal a title." });
    expect(
      validateGoal({
        title: "Run",
        notes: "",
        targetDate: null,
        measure: { current: 0, target: 0, unit: "km" },
      }),
    ).toMatchObject({
      ok: false,
      message: "The target must be more than zero.",
    });
  });

  test("say their measure in words", () => {
    expect(describeMeasure({ current: 3, target: 10, unit: "km" })).toBe(
      "3 of 10 km",
    );
    expect(describeMeasure({ current: 2.25, target: 5, unit: "" })).toBe(
      "2.3 of 5",
    );
  });

  test("progress comes from the measure first", () => {
    const progress = goalProgress(
      goal({
        measure: { current: 3, target: 10, unit: "km" },
        targetDate: "2026-12-01",
      }),
      { tasks: [], habits: [], checks: [] },
      today,
    );
    expect(progress.fraction).toBe(0.3);
    expect(progress.daysLeft).toBe(18);
  });

  test("then from linked tasks and the tasks of linked projects", () => {
    const progress = goalProgress(
      goal({
        links: [
          { kind: "task", targetId: "a" },
          { kind: "project", targetId: "p" },
          { kind: "task", targetId: "gone" },
        ],
      }),
      {
        tasks: [
          task("a", { status: "done" }),
          task("b", { projectId: "p" }),
          task("c", { projectId: "p", status: "done" }),
          task("sub", { projectId: "p", parentId: "b" }),
          task("other"),
        ],
        habits: [],
        checks: [],
      },
      today,
    );
    expect(progress.tasks).toEqual({ done: 2, total: 3 });
    expect(progress.fraction).toBeCloseTo(2 / 3);
  });

  test("then from how linked habits were kept, and achieved is whole", () => {
    const linked = goal({ links: [{ kind: "habit", targetId: "h" }] });
    const sources = {
      tasks: [],
      habits: [habit],
      checks: [
        { habitId: "h", date: "2026-11-10" },
        { habitId: "h", date: "2026-11-11" },
      ],
    };
    const progress = goalProgress(linked, sources, today);
    expect(progress.habits).toEqual([{ habit, done: 2, due: 4 }]);
    expect(progress.fraction).toBe(0.5);
    expect(
      goalProgress(
        { ...linked, achievedAt: "2026-11-12T10:00:00.000Z" },
        sources,
        today,
      ).fraction,
    ).toBe(1);
    expect(goalProgress(goal(), sources, today).fraction).toBeNull();
  });

  test("open goals come first by date, then achieved ones", () => {
    expect(
      sortGoals([
        goal({ id: "done", achievedAt: "2026-11-10T00:00:00.000Z" }),
        goal({ id: "undated" }),
        goal({ id: "later", targetDate: "2027-01-01" }),
        goal({ id: "soon", targetDate: "2026-12-01" }),
      ]).map((each) => each.id),
    ).toEqual(["soon", "later", "undated", "done"]);
  });

  test("links are named, and those to deleted things left out", () => {
    expect(
      goalLinkNames(
        goal({
          links: [
            { kind: "task", targetId: "a" },
            { kind: "habit", targetId: "h" },
            { kind: "project", targetId: "gone" },
          ],
        }),
        {
          tasks: [task("a", { title: "Mock exam" })],
          projects: [],
          habits: [habit],
        },
      ),
    ).toEqual([
      { kind: "task", targetId: "a", name: "Mock exam" },
      { kind: "habit", targetId: "h", name: "Revise" },
    ]);
  });
});
