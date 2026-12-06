import { z } from "zod";
import {
  count,
  date,
  findTask,
  id,
  quoted,
  restoreTask,
  taskIds,
  tool,
} from "./assistant-tool";
import { formatLocalDate, toLocalDate } from "./dates";
import { eventOccursOn, occurrenceOn } from "./events";
import { minutesToTime } from "./timetables";

// Briefings (roadmap step 7): a morning summary and an evening review,
// written by the assistant from what the workspace holds. Reviewing a day
// needs what was finished on it and what was left; moving what was left to
// another day is one change, approved and undone as one.

export const BRIEFING_TOOLS = [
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
