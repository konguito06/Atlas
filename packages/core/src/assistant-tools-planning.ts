import { z } from "zod";
import {
  date,
  endTime,
  findExam,
  findTask,
  id,
  minutesOf,
  reminderInput,
  type ToolContext,
  time,
  tool,
} from "./assistant-tool";
import { addDays, daysBetween, formatLocalDate } from "./dates";
import { freeGaps, scheduleDays } from "./schedule";
import type { TimetableColor } from "./timetables";
import { minutesToTime } from "./timetables";

// Planning: finding free time, and placing a whole plan of time blocks at
// once (decision 0005). A plan is one change: the person sees every block
// and allows or refuses all of them, and one Undo takes them all back.

/** The part of a day plans are made in, unless the person says otherwise. */
const DAY_START = "08:00";
const DAY_END = "22:00";
const MAX_DAYS = 14;

async function loadDays(context: ToolContext, dates: string[]) {
  const { data, workspaceId, today } = context;
  const timetables = await data.listTimetables(workspaceId);
  const [entries, events, exams, tasks] = await Promise.all([
    Promise.all(
      timetables.map((timetable) => data.listTimetableEntries(timetable.id)),
    ),
    data.listEvents(workspaceId),
    data.listExams(workspaceId),
    data.listTasks(workspaceId),
  ]);
  return scheduleDays(
    dates,
    { timetables, entries: entries.flat(), events, exams, tasks },
    today,
  );
}

/** Minutes after midnight now, if the context knows the time. */
function minuteNow(context: ToolContext): number | undefined {
  return context.now
    ? context.now.getHours() * 60 + context.now.getMinutes()
    : undefined;
}

const blockInput = z.object({
  date,
  startTime: time,
  endTime,
  title: z
    .string()
    .min(1)
    .max(100)
    .optional()
    .describe("Leave out to name it after the task, or Study: the exam"),
  taskId: id.optional().describe("The task it is time for, from list_tasks"),
  examId: id
    .optional()
    .describe("The exam it is time to study for, from list_exams"),
  reminder: reminderInput.optional(),
});

type BlockInput = z.infer<typeof blockInput>;

interface CheckedBlock {
  date: string;
  startMinute: number;
  endMinute: number;
  title: string;
  taskId: string | null;
  examId: string | null;
  color: TimetableColor;
  reminder: number | null;
}

/**
 * Checks a plan against the days it falls on and against itself, and
 * names each block. Throws a sentence for the model if anything clashes.
 */
async function checkPlan(
  context: ToolContext,
  blocks: BlockInput[],
): Promise<CheckedBlock[]> {
  const projects = await context.data.listProjects(context.workspaceId);
  const checked: CheckedBlock[] = [];
  for (const block of blocks) {
    const startMinute = minutesOf(block.startTime);
    const endMinute = minutesOf(block.endTime);
    if (endMinute <= startMinute) {
      throw new Error(
        `The block at ${block.startTime} on ${block.date} ends before it starts.`,
      );
    }
    let title = block.title?.trim();
    let color: TimetableColor = "blue";
    if (block.taskId) {
      const task = await findTask(context, block.taskId);
      title ??= task.title;
      color =
        projects.find((project) => project.id === task.projectId)?.color ??
        "blue";
    }
    if (block.examId) {
      const exam = await findExam(context, block.examId);
      title ??= `Study: ${exam.subject}`;
      color = "violet";
    }
    if (!title) {
      throw new Error(
        "Each block needs a title, a taskId or an examId to be named after.",
      );
    }
    checked.push({
      date: block.date,
      startMinute,
      endMinute,
      title,
      taskId: block.taskId ?? null,
      examId: block.examId ?? null,
      color,
      reminder: block.reminder ?? null,
    });
  }

  const dates = [...new Set(checked.map((block) => block.date))].sort();
  const days = await loadDays(context, dates);
  const now = minuteNow(context);
  for (const [index, block] of checked.entries()) {
    const when = `${block.title} (${formatLocalDate(block.date, context.today)}, ${minutesToTime(block.startMinute)})`;
    if (
      block.date < context.today ||
      (block.date === context.today &&
        now !== undefined &&
        block.startMinute < now)
    ) {
      throw new Error(`${when} would start in the past.`);
    }
    const day = days.find((each) => each.date === block.date);
    const clash = day?.timed.find(
      (item) =>
        item.startMinute < block.endMinute &&
        block.startMinute < item.endMinute,
    );
    if (clash) {
      throw new Error(
        `${when} overlaps “${clash.title}” (${minutesToTime(clash.startMinute)}–${minutesToTime(clash.endMinute)}). Use find_free_time.`,
      );
    }
    const other = checked.find(
      (each, at) =>
        at !== index &&
        each.date === block.date &&
        each.startMinute < block.endMinute &&
        block.startMinute < each.endMinute,
    );
    if (other) {
      throw new Error(`${when} overlaps another block in the plan.`);
    }
  }
  return checked.sort(
    (a, b) => a.date.localeCompare(b.date) || a.startMinute - b.startMinute,
  );
}

export const PLANNING_TOOLS = [
  tool({
    name: "find_free_time",
    doing: "Looking for free time",
    description:
      "The free stretches between two dates (at most 14 days), around classes, events and blocks already there, from 08:00 to 22:00 unless dayStart and dayEnd say otherwise. Today starts from now. Use it before plan_time_blocks.",
    input: z.object({
      from: date,
      to: date,
      minMinutes: z.number().int().min(15).max(480).default(30),
      dayStart: time.default(DAY_START),
      dayEnd: endTime.default(DAY_END),
    }),
    async run({ from, to, minMinutes, dayStart, dayEnd }, context) {
      const length = Math.min(Math.max(daysBetween(from, to), 0), MAX_DAYS - 1);
      const dates = Array.from({ length: length + 1 }, (_, index) =>
        addDays(from, index),
      );
      const days = await loadDays(context, dates);
      const now = minuteNow(context);
      return days
        .filter((day) => day.date >= context.today)
        .map((day) => {
          let start = minutesOf(dayStart);
          if (day.date === context.today && now !== undefined) {
            start = Math.max(start, Math.ceil(now / 15) * 15);
          }
          return {
            date: day.date,
            day: formatLocalDate(day.date, context.today),
            free: freeGaps(day, start, minutesOf(dayEnd), minMinutes).map(
              (gap) => ({
                from: minutesToTime(gap.startMinute),
                to: minutesToTime(gap.endMinute),
                minutes: gap.endMinute - gap.startMinute,
              }),
            ),
          };
        });
    },
  }),

  tool({
    name: "plan_time_blocks",
    doing: "Planning",
    description:
      "Places a whole plan of time blocks at once: time set aside for tasks (taskId), for studying for exams (examId), or for anything else (title). Use it to plan a day, a week or a study plan for an exam. Blocks must not overlap each other or what is already there; check with find_free_time first. The person sees every block and allows or refuses the plan as one change.",
    input: z.object({
      blocks: z.array(blockInput).min(1).max(30),
    }),
    summary: async ({ blocks }, context) => {
      const checked = await checkPlan(context, blocks);
      const lines = checked.map(
        (block) =>
          `• ${formatLocalDate(block.date, context.today)}, ${minutesToTime(block.startMinute)}–${minutesToTime(block.endMinute)}: ${block.title}`,
      );
      return `Plan ${checked.length} ${
        checked.length === 1 ? "time block" : "time blocks"
      }:\n${lines.join("\n")}`;
    },
    async run({ blocks }, context) {
      const checked = await checkPlan(context, blocks);
      const created: string[] = [];
      try {
        for (const block of checked) {
          const event = await context.data.createEvent({
            id: crypto.randomUUID(),
            workspaceId: context.workspaceId,
            title: block.title,
            date: block.date,
            startMinute: block.startMinute,
            endMinute: block.endMinute,
            location: "",
            notes: "",
            color: block.color,
            repeat: null,
            reminder: block.reminder,
            taskId: block.taskId,
            examId: block.examId,
          });
          created.push(event.id);
        }
      } catch (cause) {
        // A plan is placed whole or not at all.
        for (const eventId of created) await context.data.deleteEvent(eventId);
        throw cause;
      }
      context.onUndo?.(async () => {
        for (const eventId of created) await context.data.deleteEvent(eventId);
      });
      return { planned: created.length };
    },
  }),
];
