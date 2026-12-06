import { z } from "zod";
import type { AtlasData, DocumentSummary, TrashedDocument } from "./data";
import type { CalendarEvent, CalendarEventDraft } from "./events";
import type { Exam, ExamDraft } from "./exams";
import type { Folder } from "./library";
import type { DocumentLink, LinkKind } from "./links";
import { REPEAT_FREQUENCIES, type RepeatRule } from "./recurrence";
import { scheduleDays } from "./schedule";
import type { Project, Task, TaskDraft } from "./tasks";
import {
  TIMETABLE_COLORS,
  type Timetable,
  type TimetableEntry,
  type TimetableEntryDraft,
  type TimetableSettings,
  timeToMinutes,
  type Weekday,
} from "./timetables";

// What every assistant tool is made of, and what several tools share. The
// tools themselves are in assistant-tools*.ts, one file per area. Every tool
// goes through AtlasData, the same door the screens use, with its input
// checked first. Tools that change something say so in plain words
// (`summary`) and only run once the person has allowed exactly that.

/** How much of a document is handed to the model at once. */
export const DOCUMENT_TEXT_LIMIT = 8000;

export interface ToolContext {
  data: AtlasData;
  workspaceId: string;
  /** Today's date where the person is, YYYY-MM-DD. */
  today: string;
  /** The moment the reply began, where the person is; absent in some tests. */
  now?: Date;
  /**
   * A tool that changes something hands over here how to put things back
   * as they were, once the change is made.
   */
  onUndo?: (undo: () => Promise<void>) => void;
}

export interface AssistantTool<Input = unknown> {
  name: string;
  /** Tells the model what the tool is for and when to use it. */
  description: string;
  input: z.ZodType<Input>;
  /** What the person is told while it runs: "Looking at your tasks". */
  doing: string;
  /**
   * Present on tools that change something: what the change is, in words
   * the person can judge. A tool with this never runs without approval.
   */
  summary?: (input: Input, context: ToolContext) => string | Promise<string>;
  /** Returns something that can be written as JSON. */
  run: (input: Input, context: ToolContext) => Promise<unknown>;
}

export const date = z.iso.date().describe("A date as YYYY-MM-DD");
export const time = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
  .describe("A 24-hour time as HH:MM");
/** An end time, which may be 24:00 for the end of the day. */
export const endTime = z
  .string()
  .regex(/^(([01]\d|2[0-3]):[0-5]\d|24:00)$/)
  .describe("A 24-hour time as HH:MM; 24:00 is midnight at the end of the day");
export const color = z.enum(TIMETABLE_COLORS);
export const id = z.string().min(1);
/** A reminder, as the model writes it: minutes before, or null for none. */
export const reminderInput = z
  .number()
  .int()
  .min(0)
  .max(2880)
  .nullable()
  .describe(
    "Remind the person this many minutes before (0 at the time, 1440 a day before); null for no reminder",
  );

/** How something repeats, as the model writes it. */
export const repeatInput = z
  .object({
    frequency: z.enum(REPEAT_FREQUENCIES),
    interval: z.number().int().min(1).max(99).default(1),
    weekdays: z
      .array(z.number().int().min(1).max(7))
      .default([])
      .describe(
        "For weekly: the weekdays, 1 is Monday; empty means the start date's weekday",
      ),
    until: z.iso
      .date()
      .nullable()
      .default(null)
      .describe("The last date, or null for forever"),
  })
  .describe("How it repeats");

/** A repeat as the model wrote it, as a rule. */
export function ruleOf(input: z.infer<typeof repeatInput>): RepeatRule {
  return { ...input, weekdays: input.weekdays as Weekday[] };
}

/** Minutes after midnight for an HH:MM the schema already checked. */
export function minutesOf(clock: string): number {
  return clock === "24:00" ? 1440 : (timeToMinutes(clock) ?? 0);
}

/** A change tool must change something. */
export function changesSomething(input: object): boolean {
  return Object.entries(input).some(
    ([key, value]) => key !== "id" && value !== undefined,
  );
}

/** "Every week" as it reads in the middle of a sentence. */
export function lowerFirst(text: string): string {
  return text.charAt(0).toLowerCase() + text.slice(1);
}

/** A name or title as the person will read it in a summary. */
export function quoted(text: string): string {
  return `“${text.trim() || "Untitled"}”`;
}

// Keeps a tool's input type attached to its functions.
export function tool<Input>(definition: AssistantTool<Input>): AssistantTool {
  return definition as AssistantTool;
}

function finder<Item extends { id: string }>(
  list: (context: ToolContext) => Promise<Item[]>,
  missing: string,
) {
  return async (context: ToolContext, itemId: string): Promise<Item> => {
    const item = (await list(context)).find(
      (candidate) => candidate.id === itemId,
    );
    if (!item) throw new Error(missing);
    return item;
  };
}

export const findTask = finder<Task>(
  ({ data, workspaceId }) => data.listTasks(workspaceId),
  "There is no task with that id.",
);
export const findProject = finder<Project>(
  ({ data, workspaceId }) => data.listProjects(workspaceId),
  "There is no project with that id.",
);
export const findExam = finder<Exam>(
  ({ data, workspaceId }) => data.listExams(workspaceId),
  "There is no exam with that id.",
);
export const findEvent = finder<CalendarEvent>(
  ({ data, workspaceId }) => data.listEvents(workspaceId),
  "There is no event with that id.",
);
export const findTimetable = finder<Timetable>(
  ({ data, workspaceId }) => data.listTimetables(workspaceId),
  "There is no timetable with that id.",
);
export const findEntry = finder<TimetableEntry>(
  async ({ data, workspaceId }) => {
    const timetables = await data.listTimetables(workspaceId);
    const entries = await Promise.all(
      timetables.map((timetable) => data.listTimetableEntries(timetable.id)),
    );
    return entries.flat();
  },
  "There is no timetable class with that id.",
);
export const findDocument = finder<DocumentSummary>(
  ({ data, workspaceId }) => data.listDocuments(workspaceId),
  "There is no document with that id.",
);
export const findTrashedDocument = finder<TrashedDocument>(
  ({ data, workspaceId }) => data.listTrash(workspaceId),
  "There is no document with that id in the trash.",
);
export const findFolder = finder<Folder>(
  ({ data, workspaceId }) => data.listFolders(workspaceId),
  "There is no folder with that id.",
);

/** "3 subtasks", "1 task". */
export function count(amount: number, one: string, many = `${one}s`): string {
  return `${amount} ${amount === 1 ? one : many}`;
}

// What it takes to put an item back as it was: everything the person can
// edit, without the id and the times the database keeps.

export function taskDraftOf(task: Task): TaskDraft {
  const {
    title,
    notes,
    priority,
    dueDate,
    dueTime,
    projectId,
    examId,
    parentId,
  } = task;
  return {
    title,
    notes,
    priority,
    dueDate,
    dueTime,
    projectId,
    examId,
    parentId,
    repeat: task.repeat ?? null,
    reminder: task.reminder ?? null,
  };
}

export function examDraftOf(exam: Exam): ExamDraft {
  const { subject, date, time, location, notes } = exam;
  return {
    subject,
    date,
    time,
    location,
    notes,
    reminder: exam.reminder ?? null,
  };
}

export function eventDraftOf(event: CalendarEvent): CalendarEventDraft {
  const { title, date, startMinute, endMinute, location, notes, color } = event;
  return {
    title,
    date,
    startMinute,
    endMinute,
    location,
    notes,
    color,
    repeat: event.repeat ?? null,
    reminder: event.reminder ?? null,
    taskId: event.taskId ?? null,
    examId: event.examId ?? null,
  };
}

export function timetableSettingsOf({
  name,
  days,
  startHour,
  endHour,
}: Timetable): TimetableSettings {
  return { name, days, startHour, endHour };
}

export function entryDraftOf(entry: TimetableEntry): TimetableEntryDraft {
  const { title, day, startMinute, endMinute, location, color } = entry;
  return { title, day, startMinute, endMinute, location, color };
}

/** The document links of the given tasks, events or exams. */
export async function linksTo(
  { data, workspaceId }: ToolContext,
  kind: LinkKind,
  targetIds: string[],
): Promise<DocumentLink[]> {
  const ids = new Set(targetIds);
  return (await data.listDocumentLinks(workspaceId)).filter(
    (link) => link.kind === kind && ids.has(link.targetId),
  );
}

/** Puts links back, skipping any whose document has gone since. */
export async function restoreLinks(
  { data, workspaceId }: ToolContext,
  links: DocumentLink[],
): Promise<void> {
  const documents = new Set(
    (await data.listDocuments(workspaceId)).map((document) => document.id),
  );
  for (const link of links) {
    if (documents.has(link.documentId)) await data.linkDocument(link);
  }
}

/**
 * Puts a task back as it was before a change that may have finished it.
 * Finishing a repeating task adds the next one, so any task added that way
 * since `existing` was taken is removed first.
 */
export async function restoreTask(
  context: ToolContext,
  task: Task,
  existing: Set<string>,
): Promise<void> {
  const { data, workspaceId } = context;
  for (const added of await data.listTasks(workspaceId)) {
    if (added.repeatOf === task.id && !existing.has(added.id)) {
      await data.deleteTask(added.id);
    }
  }
  await data.updateTask(task.id, { ...taskDraftOf(task), status: task.status });
}

/** The ids of every task now, to tell later which were added. */
export async function taskIds({
  data,
  workspaceId,
}: ToolContext): Promise<Set<string>> {
  return new Set((await data.listTasks(workspaceId)).map((task) => task.id));
}

/** Adds a deleted task back with its id, status included. */
export async function recreateTask(
  { data, workspaceId }: ToolContext,
  task: Task,
): Promise<void> {
  await data.createTask({ id: task.id, workspaceId, ...taskDraftOf(task) });
  if (task.status !== "todo") {
    await data.updateTask(task.id, { status: task.status });
  }
}

/**
 * The schedule of some dates as the person sees it: timetables, events,
 * exams, tasks due, and outside calendars as they were last read.
 */
export async function loadSchedule(
  { data, workspaceId, today }: ToolContext,
  dates: string[],
) {
  const timetables = await data.listTimetables(workspaceId);
  const [entries, events, exams, tasks, calendars] = await Promise.all([
    Promise.all(
      timetables.map((timetable) => data.listTimetableEntries(timetable.id)),
    ),
    data.listEvents(workspaceId),
    data.listExams(workspaceId),
    data.listTasks(workspaceId),
    data.listCalendarFeeds(workspaceId),
  ]);
  return scheduleDays(
    dates,
    { timetables, entries: entries.flat(), events, exams, tasks, calendars },
    today,
  );
}
