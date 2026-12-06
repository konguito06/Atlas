import { z } from "zod";
import {
  color,
  date,
  id,
  quoted,
  type ToolContext,
  tool,
} from "./assistant-tool";
import { addDays, formatLocalDate } from "./dates";
import {
  ALL_WEEKDAYS,
  checksByHabit,
  describeHabitDays,
  type Habit,
  habitDueOn,
  habitRate,
  habitStreak,
  validateHabit,
} from "./habits";

// Habits (roadmap step 10): the assistant can see how they are going, and,
// after asking, add, change, delete and tick them off.

const weekdays = z
  .array(z.number().int().min(1).max(7))
  .min(1)
  .describe(
    "ISO weekdays it is for: 1 Monday to 7 Sunday. Leave out for every day.",
  );

async function findHabit(
  context: ToolContext,
  habitId: string,
): Promise<Habit> {
  const habit = (await context.data.listHabits(context.workspaceId)).find(
    (each) => each.id === habitId,
  );
  if (!habit) throw new Error(`There is no habit with the id ${habitId}.`);
  return habit;
}

/** Every day a habit was done, for putting it back after a delete. */
async function datesDone(context: ToolContext, habitId: string) {
  return (
    await context.data.listHabitChecks(
      context.workspaceId,
      "0000-01-01",
      "9999-12-31",
    )
  )
    .filter((check) => check.habitId === habitId)
    .map((check) => check.date);
}

export const HABIT_TOOLS = [
  tool({
    name: "list_habits",
    doing: "Looking at your habits",
    description:
      "The person's habits: the days each is for, whether it is due and done today, its streak (days in a row) and how often it was kept in the last 30 days.",
    input: z.object({}),
    async run(_input, context) {
      const { data, workspaceId, today } = context;
      const [habits, checks] = await Promise.all([
        data.listHabits(workspaceId),
        data.listHabitChecks(workspaceId, addDays(today, -400), today),
      ]);
      const done = checksByHabit(checks);
      return habits.map((habit) => {
        const dates = done.get(habit.id) ?? new Set<string>();
        const rate = habitRate(habit, dates, today);
        return {
          id: habit.id,
          name: habit.name,
          days: describeHabitDays(habit.days),
          dueToday: habitDueOn(habit, today),
          doneToday: dates.has(today),
          streak: habitStreak(habit, dates, today),
          last30Days: `${rate.done} of ${rate.due}`,
        };
      });
    },
  }),

  tool({
    name: "create_habit",
    doing: "Adding a habit",
    description: "Adds a habit to keep on some weekdays, or every day.",
    input: z.object({
      name: z.string().min(1).max(100),
      days: weekdays.optional(),
      color: color.optional(),
    }),
    summary: async ({ name, days }) =>
      `Add the habit ${quoted(name)}, ${describeHabitDays(
        (days ?? ALL_WEEKDAYS) as Habit["days"],
      ).toLowerCase()}`,
    async run({ name, days, color: chosen }, context) {
      const draft = validateHabit({
        name,
        days: (days ?? ALL_WEEKDAYS) as Habit["days"],
        color: chosen ?? "green",
      });
      if (!draft.ok) throw new Error(draft.message);
      const habit = await context.data.createHabit({
        id: crypto.randomUUID(),
        workspaceId: context.workspaceId,
        ...draft.value,
      });
      context.onUndo?.(() => context.data.deleteHabit(habit.id));
      return { added: habit.name, id: habit.id };
    },
  }),

  tool({
    name: "update_habit",
    doing: "Changing a habit",
    description: "Renames a habit, changes its days or its colour.",
    input: z.object({
      id,
      name: z.string().min(1).max(100).optional(),
      days: weekdays.optional(),
      color: color.optional(),
    }),
    summary: async ({ id: habitId, name, days }, context) => {
      const habit = await findHabit(context, habitId);
      const parts = [
        name && `rename it ${quoted(name)}`,
        days &&
          `make it ${describeHabitDays(days as Habit["days"]).toLowerCase()}`,
      ].filter(Boolean);
      return `Change the habit ${quoted(habit.name)}${parts.length ? `: ${parts.join(", ")}` : ""}`;
    },
    async run({ id: habitId, name, days, color: chosen }, context) {
      const habit = await findHabit(context, habitId);
      const draft = validateHabit({
        name: name ?? habit.name,
        days: (days ?? habit.days) as Habit["days"],
        color: chosen ?? habit.color,
      });
      if (!draft.ok) throw new Error(draft.message);
      context.onUndo?.(async () => {
        await context.data.updateHabit(habit.id, {
          name: habit.name,
          days: habit.days,
          color: habit.color,
        });
      });
      const saved = await context.data.updateHabit(habit.id, draft.value);
      return { saved: saved.name, days: describeHabitDays(saved.days) };
    },
  }),

  tool({
    name: "delete_habit",
    doing: "Deleting a habit",
    description: "Deletes a habit and the record of the days it was done.",
    input: z.object({ id }),
    summary: async ({ id: habitId }, context) =>
      `Delete the habit ${quoted((await findHabit(context, habitId)).name)} and its record`,
    async run({ id: habitId }, context) {
      const habit = await findHabit(context, habitId);
      const dates = await datesDone(context, habit.id);
      context.onUndo?.(async () => {
        await context.data.createHabit({
          ...habit,
          workspaceId: context.workspaceId,
        });
        for (const each of dates) {
          await context.data.setHabitCheck(habit.id, each, true);
        }
      });
      await context.data.deleteHabit(habit.id);
      return { deleted: habit.name };
    },
  }),

  tool({
    name: "check_habit",
    doing: "Ticking off a habit",
    description:
      "Marks a habit done on a day (today unless a date is given), or not done with done: false.",
    input: z.object({
      id,
      date: date.optional(),
      done: z.boolean().default(true),
    }),
    summary: async ({ id: habitId, date: on, done }, context) => {
      const habit = await findHabit(context, habitId);
      const day = on ?? context.today;
      const when =
        day === context.today ? "today" : formatLocalDate(day, context.today);
      return done
        ? `Mark ${quoted(habit.name)} done ${day === context.today ? when : `on ${when}`}`
        : `Mark ${quoted(habit.name)} not done ${day === context.today ? when : `on ${when}`}`;
    },
    async run({ id: habitId, date: on, done }, context) {
      const habit = await findHabit(context, habitId);
      const day = on ?? context.today;
      if (day > context.today) {
        throw new Error("A habit can only be ticked off for today or earlier.");
      }
      const before = (await datesDone(context, habit.id)).includes(day);
      context.onUndo?.(() => context.data.setHabitCheck(habit.id, day, before));
      await context.data.setHabitCheck(habit.id, day, done);
      return { habit: habit.name, date: day, done };
    },
  }),
];
