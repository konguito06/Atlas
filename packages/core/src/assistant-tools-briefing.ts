import { z } from "zod";
import {
  count,
  date,
  findTask,
  id,
  quoted,
  restoreTask,
  type ToolContext,
  taskIds,
  tool,
} from "./assistant-tool";
import { addDays, formatLocalDate, toLocalDate } from "./dates";
import { eventOccursOn, occurrenceOn } from "./events";
import { MOOD_LABELS } from "./journal";
import { previousWeek, weekReview } from "./review";
import { minutesToTime } from "./timetables";
import { describeMinutes } from "./today";

// Briefings (roadmap step 7): a morning summary and an evening review,
// written by the assistant from what the workspace holds. Reviewing a day
// needs what was finished on it and what was left; moving what was left to
// another day is one change, approved and undone as one.

/** Everything a week's review is worked out from. */
async function reviewOf(context: ToolContext, date: string) {
  const { data, workspaceId, today } = context;
  const timetables = await data.listTimetables(workspaceId);
  const [entries, events, exams, tasks, projects, habits, checks, journal] =
    await Promise.all([
      Promise.all(
        timetables.map((timetable) => data.listTimetableEntries(timetable.id)),
      ),
      data.listEvents(workspaceId),
      data.listExams(workspaceId),
      data.listTasks(workspaceId),
      data.listProjects(workspaceId),
      data.listHabits(workspaceId),
      data.listHabitChecks(workspaceId, addDays(date, -14), addDays(date, 14)),
      data.listJournal(workspaceId),
    ]);
  return weekReview(
    {
      timetables,
      entries: entries.flat(),
      events,
      exams,
      tasks,
      projects,
      habits,
      checks,
      journal,
    },
    date,
    today,
  );
}

export const BRIEFING_TOOLS = [
  tool({
    name: "review_week",
    doing: "Looking back at the week",
    description:
      "How a week (Monday to Sunday, the one holding the date; this week by default) went, up to today, next to the week before: time spent in blocks by project or subject, class time, tasks finished and left open, habits kept, and the moods from the journal. Use it for a weekly review, and before planning a week to balance time across subjects and goals.",
    input: z.object({ date: date.optional().describe("Any day of the week") }),
    async run({ date: day }, context) {
      const on = day ?? context.today;
      const [week, before] = await Promise.all([
        reviewOf(context, on),
        reviewOf(context, previousWeek(on)),
      ]);
      const when = (value: string) => formatLocalDate(value, context.today);
      return {
        week: `${when(week.from)} to ${when(week.to)}`,
        timeInBlocks: describeMinutes(week.blockMinutes),
        timeInBlocksWeekBefore: describeMinutes(before.blockMinutes),
        byProjectOrSubject: week.time.map((each) => ({
          name: each.label,
          time: describeMinutes(each.minutes),
          weekBefore: describeMinutes(
            before.time.find((other) => other.key === each.key)?.minutes ?? 0,
          ),
        })),
        classTime: describeMinutes(week.classMinutes),
        finished: week.done.map((task) => task.title),
        finishedWeekBefore: before.done.length,
        leftOpen: week.leftOpen.map((task) => ({
          id: task.id,
          title: task.title,
          due: task.dueDate,
        })),
        habits: week.habits.map(
          (each) => `${each.habit.name}: ${each.done} of ${each.due} days`,
        ),
        moods: week.moods.flatMap((each) =>
          each.mood ? [`${when(each.date)}: ${MOOD_LABELS[each.mood]}`] : [],
        ),
      };
    },
  }),

  tool({
    name: "review_day",
    doing: "Looking back at the day",
    description:
      "How a day went: the tasks finished on it, the open tasks that were due on it or are overdue, and its time blocks with whether their task is done. Use it for an evening review.",
    input: z.object({ date: date.optional().describe("Leave out for today") }),
    async run({ date: day }, context) {
      const { data, workspaceId, today } = context;
      const on = day ?? today;
      const [tasks, events, exams] = await Promise.all([
        data.listTasks(workspaceId),
        data.listEvents(workspaceId),
        data.listExams(workspaceId),
      ]);
      const finished = tasks.filter(
        (task) =>
          task.status === "done" &&
          task.completedAt !== null &&
          toLocalDate(new Date(task.completedAt)) === on,
      );
      const left = tasks.filter(
        (task) =>
          task.status !== "done" && task.dueDate !== null && task.dueDate <= on,
      );
      const blocks = events
        .filter(
          (event) => (event.taskId || event.examId) && eventOccursOn(event, on),
        )
        .map((series) => occurrenceOn(series, on))
        .sort((a, b) => (a.startMinute ?? 0) - (b.startMinute ?? 0))
        .map((event) => {
          const task = tasks.find((each) => each.id === event.taskId);
          const exam = exams.find((each) => each.id === event.examId);
          return {
            title: event.title,
            time:
              event.startMinute === null
                ? "all day"
                : `${minutesToTime(event.startMinute)}–${minutesToTime(event.endMinute ?? event.startMinute)}`,
            forTask: task?.title,
            taskDone: task ? task.status === "done" : undefined,
            forExam: exam?.subject,
          };
        });
      return {
        date: on,
        day: formatLocalDate(on, today),
        finished: finished.map((task) => ({ id: task.id, title: task.title })),
        stillOpen: left.map((task) => ({
          id: task.id,
          title: task.title,
          due: task.dueDate,
          overdue: task.dueDate !== null && task.dueDate < on,
          priority: task.priority === "none" ? undefined : task.priority,
        })),
        blocks,
      };
    },
  }),

  tool({
    name: "move_tasks",
    doing: "Moving tasks",
    description:
      "Moves several tasks to a new due date at once, keeping their due times: for example what was left today, to tomorrow. The person allows or refuses the move as one change.",
    input: z.object({
      taskIds: z.array(id).min(1).max(30),
      dueDate: date,
    }),
    summary: async ({ taskIds: ids, dueDate }, context) => {
      const tasks = await Promise.all(
        [...new Set(ids)].map((taskId) => findTask(context, taskId)),
      );
      return `Move ${count(tasks.length, "task")} to ${formatLocalDate(dueDate, context.today)}: ${tasks
        .map((task) => quoted(task.title))
        .join(", ")}`;
    },
    async run({ taskIds: ids, dueDate }, context) {
      const tasks = await Promise.all(
        [...new Set(ids)].map((taskId) => findTask(context, taskId)),
      );
      const existing = await taskIds(context);
      context.onUndo?.(async () => {
        for (const task of tasks) await restoreTask(context, task, existing);
      });
      for (const task of tasks) {
        await context.data.updateTask(task.id, { dueDate });
      }
      return { moved: tasks.length, dueDate };
    },
  }),
];
