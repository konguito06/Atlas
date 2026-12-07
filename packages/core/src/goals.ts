import { z } from "zod";
import { daysBetween, type Validated } from "./dates";
import {
  checksByHabit,
  type Habit,
  type HabitCheck,
  habitRate,
} from "./habits";
import type { Project, Task } from "./tasks";

// Goals (roadmap step 10): something to reach, by a date or not, measured
// by a number the person updates, by the tasks and projects that lead to
// it, and by the habits that build it. Progress is worked out, never stored.

/** A number moving towards a target: "3 of 10 km". */
export interface GoalMeasure {
  current: number;
  target: number;
  /** "km", "pages", "€"; may be empty. */
  unit: string;
}

export interface GoalDraft {
  title: string;
  /** Why it matters, or how; may be empty. */
  notes: string;
  /** YYYY-MM-DD, or null for no date. */
  targetDate: string | null;
  measure: GoalMeasure | null;
}

export const GOAL_LINK_KINDS = ["task", "project", "habit"] as const;
export type GoalLinkKind = (typeof GOAL_LINK_KINDS)[number];

export interface GoalLink {
  kind: GoalLinkKind;
  targetId: string;
}

export interface Goal extends GoalDraft {
  id: string;
  /** What leads to it, by kind and id. Links to something deleted are kept and ignored. */
  links: GoalLink[];
  /** When it was marked achieved, or null while it is still open. */
  achievedAt: string | null;
  createdAt: string;
}

export const GOAL_TITLE_MAX_LENGTH = 200;
export const GOAL_NOTES_MAX_LENGTH = 5000;
export const GOAL_UNIT_MAX_LENGTH = 20;

const goalSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, "Give the goal a title.")
    .max(
      GOAL_TITLE_MAX_LENGTH,
      `Keep the title under ${GOAL_TITLE_MAX_LENGTH} characters.`,
    ),
  notes: z
    .string()
    .max(
      GOAL_NOTES_MAX_LENGTH,
      `Keep the notes under ${GOAL_NOTES_MAX_LENGTH} characters.`,
    ),
  targetDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a date, or none.")
    .nullable(),
  measure: z
    .object({
      current: z
        .number({ error: "The amount so far must be a number." })
        .min(0, "The amount so far cannot be below zero."),
      target: z
        .number({ error: "The target must be a number." })
        .positive("The target must be more than zero."),
      unit: z
        .string()
        .trim()
        .max(
          GOAL_UNIT_MAX_LENGTH,
          `Keep the unit under ${GOAL_UNIT_MAX_LENGTH} characters.`,
        ),
    })
    .nullable(),
});

export function validateGoal(draft: GoalDraft): Validated<GoalDraft> {
  const parsed = goalSchema.safeParse(draft);
  return parsed.success
    ? { ok: true, value: parsed.data }
    : {
        ok: false,
        message: parsed.error.issues[0]?.message ?? "Check the goal.",
      };
}

/** "3 of 10 km", "250 of 1000". Whole numbers stay whole. */
export function describeMeasure(measure: GoalMeasure): string {
  const number = (value: number) =>
    Number.isInteger(value) ? String(value) : value.toFixed(1);
  return `${number(measure.current)} of ${number(measure.target)}${
    measure.unit ? ` ${measure.unit}` : ""
  }`;
}

export interface GoalProgress {
  /** From the measure, then the tasks, then the habits; null with none. */
  fraction: number | null;
  measure: GoalMeasure | null;
  /** The linked tasks and the top-level tasks of linked projects. */
  tasks: { done: number; total: number } | null;
  /** Each linked habit and how it was kept in the last 30 days. */
  habits: Array<{ habit: Habit; done: number; due: number }>;
  /** Days until the target date: negative once it has passed. */
  daysLeft: number | null;
}

export function goalProgress(
  goal: Goal,
  sources: { tasks: Task[]; habits: Habit[]; checks: HabitCheck[] },
  today: string,
): GoalProgress {
  const linked = (kind: GoalLinkKind) =>
    new Set(
      goal.links
        .filter((link) => link.kind === kind)
        .map((link) => link.targetId),
    );
  const taskIds = linked("task");
  const projectIds = linked("project");
  const tasks = sources.tasks.filter(
    (task) =>
      taskIds.has(task.id) ||
      (task.parentId === null &&
        task.projectId !== null &&
        projectIds.has(task.projectId)),
  );
  const done = tasks.filter((task) => task.status === "done").length;
  const habitIds = linked("habit");
  const byHabit = checksByHabit(sources.checks);
  const habits = sources.habits
    .filter((habit) => habitIds.has(habit.id))
    .map((habit) => ({
      habit,
      ...habitRate(habit, byHabit.get(habit.id) ?? new Set(), today),
    }));

  const ratedHabits = habits.filter((each) => each.due > 0);
  const fraction = goal.measure
    ? Math.min(1, goal.measure.current / goal.measure.target)
    : tasks.length > 0
      ? done / tasks.length
      : ratedHabits.length > 0
        ? ratedHabits.reduce((sum, each) => sum + each.done / each.due, 0) /
          ratedHabits.length
        : null;

  return {
    fraction: goal.achievedAt ? 1 : fraction,
    measure: goal.measure,
    tasks: tasks.length > 0 ? { done, total: tasks.length } : null,
    habits,
    daysLeft: goal.targetDate ? daysBetween(today, goal.targetDate) : null,
  };
}

/** Open goals first, by target date (undated last), then achieved ones. */
export function sortGoals(goals: Goal[]): Goal[] {
  return [...goals].sort((a, b) => {
    if ((a.achievedAt === null) !== (b.achievedAt === null)) {
      return a.achievedAt === null ? -1 : 1;
    }
    if (a.achievedAt && b.achievedAt) {
      return b.achievedAt.localeCompare(a.achievedAt);
    }
    return (
      (a.targetDate ?? "9999").localeCompare(b.targetDate ?? "9999") ||
      a.createdAt.localeCompare(b.createdAt)
    );
  });
}

/** What a goal's links point at, by name, leaving out anything deleted. */
export function goalLinkNames(
  goal: Goal,
  sources: { tasks: Task[]; projects: Project[]; habits: Habit[] },
): Array<GoalLink & { name: string }> {
  return goal.links.flatMap((link) => {
    const name =
      link.kind === "task"
        ? sources.tasks.find((task) => task.id === link.targetId)?.title
        : link.kind === "project"
          ? sources.projects.find((project) => project.id === link.targetId)
              ?.name
          : sources.habits.find((habit) => habit.id === link.targetId)?.name;
    return name === undefined ? [] : [{ ...link, name }];
  });
}

export interface GoalsData {
  /** Every goal with its links, oldest first. */
  listGoals(workspaceId: string): Promise<Goal[]>;
  /** `createdAt` and `achievedAt` are given only to put a goal back. */
  createGoal(
    input: {
      id: string;
      workspaceId: string;
      createdAt?: string;
      achievedAt?: string | null;
    } & GoalDraft,
  ): Promise<Goal>;
  /** Changes what is passed; `achievedAt` marks it achieved, or open. */
  updateGoal(
    id: string,
    change: Partial<GoalDraft> & { achievedAt?: string | null },
  ): Promise<Goal>;
  /** Removes the goal and its links; what it linked to stays. */
  deleteGoal(id: string): Promise<void>;
  /** Linking twice keeps one link. */
  linkGoal(goalId: string, link: GoalLink): Promise<void>;
  unlinkGoal(goalId: string, link: GoalLink): Promise<void>;
}
