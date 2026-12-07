import { z } from "zod";
import { type AssistantTool, date, loadSchedule, tool } from "./assistant-tool";
import { BRIEFING_TOOLS } from "./assistant-tools-briefing";
import { DOCUMENT_TOOLS } from "./assistant-tools-documents";
import { GOAL_TOOLS } from "./assistant-tools-goals";
import { HABIT_TOOLS } from "./assistant-tools-habits";
import { JOURNAL_TOOLS } from "./assistant-tools-journal";
import { PLANNING_TOOLS } from "./assistant-tools-planning";
import { SCHEDULE_TOOLS } from "./assistant-tools-schedule";
import { TASK_TOOLS } from "./assistant-tools-tasks";
import {
  addDays,
  daysBetween,
  describeDueDate,
  formatLocalDate,
} from "./dates";
import { describeRepeat } from "./recurrence";
import { buildSearchEntries, searchEntries } from "./search";
import { minutesToTime, weekdayName } from "./timetables";

export type { AssistantTool, ToolContext } from "./assistant-tool";

// What the assistant can do in the workspace: the tools that look things up
// are here, the ones that change things are in assistant-tools-*.ts by area.
// See assistant-tool.ts for the rules every tool follows.

const READ_TOOLS = [
  tool({
    name: "get_schedule",
    doing: "Looking at your schedule",
    description:
      "What is on between two dates (at most 14 days): timetable classes, events, exams, tasks due and events from the person's outside calendars (Google, iCloud; read-only), day by day. Use it for questions about a day or a week.",
    input: z.object({ from: date, to: date }),
    async run({ from, to }, context) {
      const length = Math.min(Math.max(daysBetween(from, to), 0), 13) + 1;
      const dates = Array.from({ length }, (_, index) => addDays(from, index));
      const days = await loadSchedule(context, dates);
      return days.map((day) => ({
        date: day.date,
        weekday: formatLocalDate(day.date, context.today).split(" ")[0],
        timed: day.timed.map((item) => ({
          kind:
            item.kind === "entry"
              ? "timetable class"
              : item.kind === "outside"
                ? `from the calendar ${item.calendarName} (read-only)`
                : "event",
          id:
            item.kind === "entry"
              ? item.entry.id
              : item.kind === "event"
                ? item.event.id
                : undefined,
          repeats:
            item.kind === "event" && item.event.repeat ? true : undefined,
          forTaskId: item.kind === "event" ? item.event.taskId : undefined,
          forExamId: item.kind === "event" ? item.event.examId : undefined,
          title: item.title,
          start: minutesToTime(item.startMinute),
          end: minutesToTime(item.endMinute),
          location: item.location || undefined,
        })),
        allDay: day.allDay.map((item) => ({
          kind:
            item.kind === "task"
              ? "task due"
              : item.kind === "outside"
                ? `from the calendar ${item.calendarName} (read-only)`
                : item.kind,
          id: item.kind === "outside" ? undefined : item.id,
          repeats:
            item.kind === "event" && item.event.repeat ? true : undefined,
          forTaskId: item.kind === "event" ? item.event.taskId : undefined,
          forExamId: item.kind === "event" ? item.event.examId : undefined,
          title: item.title,
          time:
            item.kind === "exam" || item.kind === "task"
              ? (item.time ?? undefined)
              : undefined,
        })),
      }));
    },
  }),

  tool({
    name: "list_tasks",
    doing: "Looking at your tasks",
    description:
      "The person's tasks, with due dates, priority, project and linked exam. Open tasks by default.",
    input: z.object({
      show: z
        .enum(["open", "done", "all"])
        .default("open")
        .describe("Which tasks to list"),
    }),
    async run({ show }, { data, workspaceId, today }) {
      const [tasks, projects, exams] = await Promise.all([
        data.listTasks(workspaceId),
        data.listProjects(workspaceId),
        data.listExams(workspaceId),
      ]);
      return tasks
        .filter(
          (task) =>
            show === "all" || (task.status === "done") === (show === "done"),
        )
        .map((task) => ({
          id: task.id,
          title: task.title,
          status: task.status,
          priority: task.priority === "none" ? undefined : task.priority,
          dueDate: task.dueDate ?? undefined,
          dueTime: task.dueTime ?? undefined,
          due: task.dueDate ? describeDueDate(task.dueDate, today) : undefined,
          overdue:
            task.status !== "done" && task.dueDate !== null
              ? task.dueDate < today
              : undefined,
          project: projects.find((project) => project.id === task.projectId)
            ?.name,
          projectId: task.projectId ?? undefined,
          examId: task.examId ?? undefined,
          parentId: task.parentId ?? undefined,
          exam: exams.find((exam) => exam.id === task.examId)?.subject,
          subtaskOf: tasks.find((parent) => parent.id === task.parentId)?.title,
          notes: task.notes || undefined,
          repeats:
            task.repeat && task.dueDate
              ? describeRepeat(task.dueDate, task.repeat, today)
              : undefined,
        }));
    },
  }),

  tool({
    name: "list_exams",
    doing: "Checking your exams",
    description:
      "The person's exams with their dates and how many days away each is. Negative days are in the past.",
    input: z.object({}),
    async run(_input, { data, workspaceId, today }) {
      const [exams, tasks] = await Promise.all([
        data.listExams(workspaceId),
        data.listTasks(workspaceId),
      ]);
      return exams
        .sort((a, b) => a.date.localeCompare(b.date))
        .map((exam) => {
          const linked = tasks.filter((task) => task.examId === exam.id);
          return {
            id: exam.id,
            subject: exam.subject,
            date: exam.date,
            time: exam.time ?? undefined,
            daysAway: daysBetween(today, exam.date),
            location: exam.location || undefined,
            notes: exam.notes || undefined,
            tasks: linked.map((task) => ({
              title: task.title,
              done: task.status === "done",
            })),
          };
        });
    },
  }),

  tool({
    name: "search_workspace",
    doing: "Searching your workspace",
    description:
      "Finds documents (by title and content), tasks, exams and events that contain the given words. Use a few key words, not a sentence.",
    input: z.object({ query: z.string().min(1).max(200) }),
    async run({ query }, { data, workspaceId, today }) {
      const [documents, texts, folders, tasks, projects, exams, events] =
        await Promise.all([
          data.listDocuments(workspaceId),
          data.listDocumentTexts(workspaceId),
          data.listFolders(workspaceId),
          data.listTasks(workspaceId),
          data.listProjects(workspaceId),
          data.listExams(workspaceId),
          data.listEvents(workspaceId),
        ]);
      const entries = buildSearchEntries(
        { documents, texts, folders, tasks, projects, exams, events },
        today,
      );
      return searchEntries(entries, query, 8).map((result) => ({
        kind: result.kind,
        id: result.id,
        title: result.title,
        detail: result.detail || undefined,
        excerpt: result.snippet,
      }));
    },
  }),

  tool({
    name: "list_projects",
    doing: "Looking at your projects",
    description:
      "The person's projects, with how many open and finished tasks each has.",
    input: z.object({}),
    async run(_input, { data, workspaceId }) {
      const [projects, tasks] = await Promise.all([
        data.listProjects(workspaceId),
        data.listTasks(workspaceId),
      ]);
      return projects.map((project) => {
        const own = tasks.filter((task) => task.projectId === project.id);
        return {
          id: project.id,
          name: project.name,
          color: project.color,
          openTasks: own.filter((task) => task.status !== "done").length,
          doneTasks: own.filter((task) => task.status === "done").length,
        };
      });
    },
  }),

  tool({
    name: "list_timetables",
    doing: "Looking at your timetables",
    description:
      "The person's weekly timetables, with the weekdays and hours each shows and every class in it.",
    input: z.object({}),
    async run(_input, { data, workspaceId }) {
      const timetables = await data.listTimetables(workspaceId);
      return Promise.all(
        timetables.map(async (timetable) => ({
          id: timetable.id,
          name: timetable.name,
          days: timetable.days.map((day) => weekdayName(day)),
          hours: `${timetable.startHour}:00 to ${timetable.endHour}:00`,
          classes: (await data.listTimetableEntries(timetable.id))
            .sort((a, b) => a.day - b.day || a.startMinute - b.startMinute)
            .map((entry) => ({
              id: entry.id,
              title: entry.title,
              day: weekdayName(entry.day),
              start: minutesToTime(entry.startMinute),
              end: minutesToTime(entry.endMinute),
              location: entry.location || undefined,
            })),
        })),
      );
    },
  }),
];

/** Every tool the assistant has. */
export const ASSISTANT_TOOLS: AssistantTool[] = [
  ...READ_TOOLS,
  ...DOCUMENT_TOOLS,
  ...TASK_TOOLS,
  ...SCHEDULE_TOOLS,
  ...PLANNING_TOOLS,
  ...BRIEFING_TOOLS,
  ...HABIT_TOOLS,
  ...JOURNAL_TOOLS,
  ...GOAL_TOOLS,
];
