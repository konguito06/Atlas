import { z } from "zod";
import {
  date,
  findProject,
  findTask,
  id,
  quoted,
  type ToolContext,
  tool,
} from "./assistant-tool";
import { addDays, formatLocalDate } from "./dates";
import {
  describeMeasure,
  GOAL_LINK_KINDS,
  type Goal,
  type GoalLink,
  goalLinkNames,
  goalProgress,
  sortGoals,
  validateGoal,
} from "./goals";

// Goals (roadmap step 10): the assistant can see how each is going and,
// after asking, add, change, link, achieve and delete them.

async function findGoal(context: ToolContext, goalId: string): Promise<Goal> {
  const goal = (await context.data.listGoals(context.workspaceId)).find(
    (each) => each.id === goalId,
  );
  if (!goal) throw new Error(`There is no goal with the id ${goalId}.`);
  return goal;
}

async function targetName(context: ToolContext, link: GoalLink) {
  if (link.kind === "task")
    return (await findTask(context, link.targetId)).title;
  if (link.kind === "project") {
    return (await findProject(context, link.targetId)).name;
  }
  const habit = (await context.data.listHabits(context.workspaceId)).find(
    (each) => each.id === link.targetId,
  );
  if (!habit)
    throw new Error(`There is no habit with the id ${link.targetId}.`);
  return habit.name;
}

const measure = z
  .object({
    current: z.number().min(0),
    target: z.number().positive(),
    unit: z.string().max(20).default(""),
  })
  .describe("A number to reach: how far along and the target, with a unit");

const link = z.object({
  kind: z.enum(GOAL_LINK_KINDS),
  targetId: id.describe("The task, project or habit id"),
});

export const GOAL_TOOLS = [
  tool({
    name: "list_goals",
    doing: "Looking at your goals",
    description:
      "The person's goals: target date and days left, the measure, the linked tasks, projects and habits, and progress (0 to 100) worked out from them. Open goals first.",
    input: z.object({}),
    async run(_input, context) {
      const { data, workspaceId, today } = context;
      const [goals, tasks, projects, habits, checks] = await Promise.all([
        data.listGoals(workspaceId),
        data.listTasks(workspaceId),
        data.listProjects(workspaceId),
        data.listHabits(workspaceId),
        data.listHabitChecks(workspaceId, addDays(today, -40), today),
      ]);
      return sortGoals(goals).map((goal) => {
        const progress = goalProgress(goal, { tasks, habits, checks }, today);
        return {
          id: goal.id,
          title: goal.title,
          notes: goal.notes || undefined,
          achieved: goal.achievedAt ? true : undefined,
          targetDate: goal.targetDate ?? undefined,
          daysLeft: progress.daysLeft ?? undefined,
          measure: goal.measure ? describeMeasure(goal.measure) : undefined,
          progress:
            progress.fraction === null
              ? undefined
              : Math.round(progress.fraction * 100),
          tasks: progress.tasks
            ? `${progress.tasks.done} of ${progress.tasks.total} done`
            : undefined,
          links: goalLinkNames(goal, { tasks, projects, habits }),
        };
      });
    },
  }),

  tool({
    name: "create_goal",
    doing: "Adding a goal",
    description:
      "Adds a goal: a title, optionally why it matters (notes), a target date, and a measure (a number to reach). Link tasks, projects and habits to it afterwards with link_goal.",
    input: z.object({
      title: z.string().min(1).max(200),
      notes: z.string().max(5000).default(""),
      targetDate: date.optional(),
      measure: measure.optional(),
    }),
    summary: async ({ title, targetDate, measure: target }, context) =>
      [
        `Add the goal ${quoted(title)}`,
        targetDate && `by ${formatLocalDate(targetDate, context.today)}`,
        target && `measured as ${describeMeasure(target)}`,
      ]
        .filter(Boolean)
        .join(", "),
    async run({ title, notes, targetDate, measure: target }, context) {
      const draft = validateGoal({
        title,
        notes,
        targetDate: targetDate ?? null,
        measure: target ?? null,
      });
      if (!draft.ok) throw new Error(draft.message);
      const goal = await context.data.createGoal({
        id: crypto.randomUUID(),
        workspaceId: context.workspaceId,
        ...draft.value,
      });
      context.onUndo?.(() => context.data.deleteGoal(goal.id));
      return { added: goal.title, id: goal.id };
    },
  }),

  tool({
    name: "update_goal",
    doing: "Changing a goal",
    description:
      "Changes a goal: title, notes, target date (null for none), the measure (null for none; to record progress, pass it with the new current amount), or whether it is achieved. Pass only what changes.",
    input: z.object({
      id,
      title: z.string().min(1).max(200).optional(),
      notes: z.string().max(5000).optional(),
      targetDate: date.nullable().optional(),
      measure: measure.nullable().optional(),
      achieved: z.boolean().optional(),
    }),
    summary: async ({ id: goalId, ...change }, context) => {
      const goal = await findGoal(context, goalId);
      const parts = [
        change.title && `rename it ${quoted(change.title)}`,
        change.notes !== undefined && "change its notes",
        change.targetDate !== undefined &&
          (change.targetDate
            ? `set its date to ${formatLocalDate(change.targetDate, context.today)}`
            : "remove its date"),
        change.measure !== undefined &&
          (change.measure
            ? `set it to ${describeMeasure(change.measure)}`
            : "remove its measure"),
        change.achieved === true && "mark it achieved",
        change.achieved === false && "reopen it",
      ].filter(Boolean);
      return `Change the goal ${quoted(goal.title)}: ${parts.join(", ") || "nothing"}`;
    },
    async run({ id: goalId, achieved, ...change }, context) {
      const goal = await findGoal(context, goalId);
      const draft = validateGoal({
        title: change.title ?? goal.title,
        notes: change.notes ?? goal.notes,
        targetDate:
          change.targetDate === undefined ? goal.targetDate : change.targetDate,
        measure: change.measure === undefined ? goal.measure : change.measure,
      });
      if (!draft.ok) throw new Error(draft.message);
      context.onUndo?.(async () => {
        await context.data.updateGoal(goal.id, {
          title: goal.title,
          notes: goal.notes,
          targetDate: goal.targetDate,
          measure: goal.measure,
          achievedAt: goal.achievedAt,
        });
      });
      const saved = await context.data.updateGoal(goal.id, {
        ...draft.value,
        ...(achieved === undefined
          ? {}
          : {
              achievedAt: achieved
                ? (goal.achievedAt ?? new Date().toISOString())
                : null,
            }),
      });
      return {
        saved: saved.title,
        measure: saved.measure ? describeMeasure(saved.measure) : undefined,
        achieved: saved.achievedAt !== null,
      };
    },
  }),

  tool({
    name: "link_goal",
    doing: "Linking a goal",
    description:
      "Links a task, a project (all its tasks count) or a habit to a goal, so its progress counts towards it, or unlinks it with linked: false.",
    input: z.object({ goalId: id, link, linked: z.boolean().default(true) }),
    summary: async ({ goalId, link: target, linked }, context) => {
      const goal = await findGoal(context, goalId);
      const name = await targetName(context, target);
      return linked
        ? `Link the ${target.kind} ${quoted(name)} to the goal ${quoted(goal.title)}`
        : `Unlink the ${target.kind} ${quoted(name)} from the goal ${quoted(goal.title)}`;
    },
    async run({ goalId, link: target, linked }, context) {
      const goal = await findGoal(context, goalId);
      await targetName(context, target);
      const before = goal.links.some(
        (each) =>
          each.kind === target.kind && each.targetId === target.targetId,
      );
      context.onUndo?.(() =>
        before
          ? context.data.linkGoal(goal.id, target)
          : context.data.unlinkGoal(goal.id, target),
      );
      if (linked) await context.data.linkGoal(goal.id, target);
      else await context.data.unlinkGoal(goal.id, target);
      return { goal: goal.title, linked };
    },
  }),

  tool({
    name: "delete_goal",
    doing: "Deleting a goal",
    description:
      "Deletes a goal. The tasks, projects and habits linked to it stay.",
    input: z.object({ id }),
    summary: async ({ id: goalId }, context) =>
      `Delete the goal ${quoted((await findGoal(context, goalId)).title)}`,
    async run({ id: goalId }, context) {
      const goal = await findGoal(context, goalId);
      context.onUndo?.(async () => {
        await context.data.createGoal({
          ...goal,
          workspaceId: context.workspaceId,
        });
        for (const each of goal.links)
          await context.data.linkGoal(goal.id, each);
      });
      await context.data.deleteGoal(goal.id);
      return { deleted: goal.title };
    },
  }),
];
