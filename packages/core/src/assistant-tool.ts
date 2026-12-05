import { z } from "zod";
import type { AtlasData, DocumentSummary, TrashedDocument } from "./data";
import type { CalendarEvent } from "./events";
import type { Exam } from "./exams";
import type { Folder } from "./library";
import type { Project, Task } from "./tasks";
import {
  TIMETABLE_COLORS,
  type Timetable,
  type TimetableEntry,
  timeToMinutes,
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
