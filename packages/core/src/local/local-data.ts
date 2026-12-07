import type { CalendarFeed, OutsideEvent } from "../calendars";
import type { AtlasData, DocumentSummary, TrashedDocument } from "../data";
import { toLocalDate } from "../dates";
import {
  createEmptyDocument,
  documentToPlainText,
  parseDocument,
} from "../document";
import type { CalendarEvent, EventRepeat } from "../events";
import type { Exam } from "../exams";
import type { Goal, GoalLinkKind } from "../goals";
import type { Habit } from "../habits";
import type { JournalMood, JournalSummary } from "../journal";
import type { DocumentType, FileKind, Folder } from "../library";
import type { DocumentLink, LinkKind } from "../links";
import type { RepeatRule } from "../recurrence";
import {
  nextDueDate,
  type Project,
  type ProjectColor,
  type Task,
  type TaskPriority,
  type TaskStatus,
} from "../tasks";
import type {
  Timetable,
  TimetableColor,
  TimetableEntry,
  Weekday,
} from "../timetables";
import type { SqlDatabase, SqlValue } from "./sql-database";

/** The one workspace that exists while data lives on the device. */
export const LOCAL_WORKSPACE = { id: "local", name: "Personal" } as const;

interface DocumentRow {
  id: string;
  title: string;
  type: string;
  favorite: number;
  folder_id: string | null;
  created_at: string;
  updated_at: string;
  file_stored_name: string | null;
  file_original_name: string | null;
  file_size: number | null;
  file_kind: string | null;
  auto_trash: number;
}

interface TrashedRow extends DocumentRow {
  deleted_at: string;
}

interface TaskRow {
  id: string;
  title: string;
  notes: string;
  status: string;
  priority: string;
  due_date: string | null;
  due_time: string | null;
  project_id: string | null;
  exam_id: string | null;
  parent_id: string | null;
  repeat: string | null;
  repeat_of: string | null;
  reminder: number | null;
  completed_at: string | null;
  created_at: string;
}

interface EventRow {
  id: string;
  title: string;
  date: string;
  start_minute: number | null;
  end_minute: number | null;
  location: string;
  notes: string;
  color: string;
  repeat: string | null;
  reminder: number | null;
  task_id: string | null;
  exam_id: string | null;
  created_at: string;
}

interface ExamRow {
  id: string;
  subject: string;
  date: string;
  time: string | null;
  location: string;
  notes: string;
  reminder: number | null;
  created_at: string;
}

interface ProjectRow {
  id: string;
  name: string;
  color: string;
}

interface TimetableRow {
  id: string;
  name: string;
  days: string;
  start_hour: number;
  end_hour: number;
}

interface EntryRow {
  id: string;
  timetable_id: string;
  title: string;
  day: number;
  start_minute: number;
  end_minute: number;
  location: string;
  color: string;
}

const DOCUMENT_COLUMNS =
  "id, title, type, favorite, folder_id, created_at, updated_at, file_stored_name, file_original_name, file_size, file_kind, auto_trash";
const FOLDER_COLUMNS = "id, name";
const TASK_COLUMNS =
  "id, title, notes, status, priority, due_date, due_time, project_id, exam_id, parent_id, repeat, repeat_of, reminder, completed_at, created_at";
const EVENT_COLUMNS =
  "id, title, date, start_minute, end_minute, location, notes, color, repeat, reminder, task_id, exam_id, created_at";
const EXAM_COLUMNS =
  "id, subject, date, time, location, notes, reminder, created_at";
const PROJECT_COLUMNS = "id, name, color";
const TIMETABLE_COLUMNS = "id, name, days, start_hour, end_hour";
const GOAL_COLUMNS =
  "id, title, notes, target_date, measure_current, measure_target, measure_unit, achieved_at, created_at";
const HABIT_COLUMNS = "id, name, days, color, created_at";
const FEED_COLUMNS =
  "id, name, url, color, events, synced_at, error, created_at";
const ENTRY_COLUMNS =
  "id, timetable_id, title, day, start_minute, end_minute, location, color";

function toDocument(row: DocumentRow): DocumentSummary {
  return {
    id: row.id,
    title: row.title,
    type: row.type as DocumentType,
    favorite: row.favorite === 1,
    folderId: row.folder_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    ...(row.type === "file" && row.file_stored_name
      ? {
          file: {
            storedName: row.file_stored_name,
            originalName: row.file_original_name ?? row.file_stored_name,
            size: row.file_size ?? 0,
            kind: (row.file_kind ?? "other") as FileKind,
          },
        }
      : {}),
    ...(row.auto_trash === 1 ? { autoTrash: true as const } : {}),
  };
}

function toTrashed(row: TrashedRow): TrashedDocument {
  return { ...toDocument(row), deletedAt: row.deleted_at };
}

// The tables' CHECK rules constrain these values, so the casts hold.
function toTask(row: TaskRow): Task {
  return {
    id: row.id,
    title: row.title,
    notes: row.notes,
    status: row.status as TaskStatus,
    priority: row.priority as TaskPriority,
    dueDate: row.due_date,
    dueTime: row.due_time,
    projectId: row.project_id,
    examId: row.exam_id,
    parentId: row.parent_id,
    ...(row.repeat ? { repeat: JSON.parse(row.repeat) as RepeatRule } : {}),
    ...(row.repeat_of ? { repeatOf: row.repeat_of } : {}),
    ...(row.reminder !== null ? { reminder: row.reminder } : {}),
    completedAt: row.completed_at,
    createdAt: row.created_at,
  };
}

function toEvent(row: EventRow): CalendarEvent {
  return {
    id: row.id,
    title: row.title,
    date: row.date,
    startMinute: row.start_minute,
    endMinute: row.end_minute,
    location: row.location,
    notes: row.notes,
    color: row.color as TimetableColor,
    ...(row.repeat ? { repeat: JSON.parse(row.repeat) as EventRepeat } : {}),
    ...(row.reminder !== null ? { reminder: row.reminder } : {}),
    ...(row.task_id ? { taskId: row.task_id } : {}),
    ...(row.exam_id ? { examId: row.exam_id } : {}),
    createdAt: row.created_at,
  };
}

interface GoalRow {
  id: string;
  title: string;
  notes: string;
  target_date: string | null;
  measure_current: number | null;
  measure_target: number | null;
  measure_unit: string | null;
  achieved_at: string | null;
  created_at: string;
}

function toGoal(
  row: GoalRow,
  links: Array<{ goal_id: string; kind: string; target_id: string }>,
): Goal {
  return {
    id: row.id,
    title: row.title,
    notes: row.notes,
    targetDate: row.target_date,
    measure:
      row.measure_target === null || row.measure_current === null
        ? null
        : {
            current: row.measure_current,
            target: row.measure_target,
            unit: row.measure_unit ?? "",
          },
    links: links
      .filter((link) => link.goal_id === row.id)
      .map((link) => ({
        kind: link.kind as GoalLinkKind,
        targetId: link.target_id,
      })),
    achievedAt: row.achieved_at,
    createdAt: row.created_at,
  };
}

interface HabitRow {
  id: string;
  name: string;
  days: string;
  color: string;
  created_at: string;
}

function toHabit(row: HabitRow): Habit {
  return {
    id: row.id,
    name: row.name,
    days: JSON.parse(row.days) as Weekday[],
    color: row.color as TimetableColor,
    createdAt: row.created_at,
  };
}

interface FeedRow {
  id: string;
  name: string;
  url: string;
  color: string;
  events: string;
  synced_at: string | null;
  error: string | null;
  created_at: string;
}

function toFeed(row: FeedRow): CalendarFeed {
  return {
    id: row.id,
    name: row.name,
    url: row.url,
    color: row.color as TimetableColor,
    events: JSON.parse(row.events) as OutsideEvent[],
    syncedAt: row.synced_at,
    error: row.error,
    createdAt: row.created_at,
  };
}

function toExam(row: ExamRow): Exam {
  return {
    id: row.id,
    subject: row.subject,
    date: row.date,
    time: row.time,
    location: row.location,
    notes: row.notes,
    ...(row.reminder !== null ? { reminder: row.reminder } : {}),
    createdAt: row.created_at,
  };
}

function toProject(row: ProjectRow): Project {
  return { id: row.id, name: row.name, color: row.color as ProjectColor };
}

// The table's CHECK rules constrain days and colours, so the casts hold.
function toTimetable(row: TimetableRow): Timetable {
  return {
    id: row.id,
    name: row.name,
    days: JSON.parse(row.days) as Weekday[],
    startHour: row.start_hour,
    endHour: row.end_hour,
  };
}

function toEntry(row: EntryRow): TimetableEntry {
  return {
    id: row.id,
    timetableId: row.timetable_id,
    title: row.title,
    day: row.day as Weekday,
    startMinute: row.start_minute,
    endMinute: row.end_minute,
    location: row.location,
    color: row.color as TimetableColor,
  };
}

/**
 * The data layer, backed by a SQLite database on the device.
 */
export function createLocalAtlasData(db: SqlDatabase): AtlasData {
  const now = () => new Date().toISOString();

  // Runs a write, turning any database failure into a message for people.
  async function write(message: string, sql: string, params: SqlValue[]) {
    try {
      await db.execute(sql, params);
    } catch {
      throw new Error(message);
    }
  }

  // Reads back the row a write touched; a missing row means the write failed.
  async function loadGoal(message: string, id: string): Promise<Goal> {
    const row = await one<GoalRow>(message, "goals", GOAL_COLUMNS, id);
    const links = await db.select<{
      goal_id: string;
      kind: string;
      target_id: string;
    }>(
      "SELECT goal_id, kind, target_id FROM goal_links WHERE goal_id = ? ORDER BY kind, target_id",
      [id],
    );
    return toGoal(row, links);
  }

  async function one<Row>(
    message: string,
    table: string,
    columns: string,
    id: string,
  ): Promise<Row> {
    const [row] = await db.select<Row>(
      `SELECT ${columns} FROM ${table} WHERE id = ?`,
      [id],
    );
    if (!row) throw new Error(message);
    return row;
  }

  /**
   * Adds the task that follows a repeating one just finished: the same
   * task, due on the rule's next date, with its subtasks unticked. The
   * finished one stops repeating, so reopening it adds nothing more.
   */
  async function repeatTask(task: Task, message: string) {
    await write(message, "UPDATE tasks SET repeat = NULL WHERE id = ?", [
      task.id,
    ]);
    const due = nextDueDate(task, toLocalDate(new Date()));
    if (!due) return;
    const timestamp = now();
    const nextId = crypto.randomUUID();
    await write(
      message,
      "INSERT INTO tasks (id, title, notes, priority, due_date, due_time, project_id, exam_id, repeat, repeat_of, reminder, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      [
        nextId,
        task.title,
        task.notes,
        task.priority,
        due,
        task.dueTime,
        task.projectId,
        task.examId,
        JSON.stringify(task.repeat),
        task.id,
        task.reminder ?? null,
        timestamp,
        timestamp,
      ],
    );
    const subtasks = await db.select<{
      title: string;
      notes: string;
      priority: string;
    }>(
      "SELECT title, notes, priority FROM tasks WHERE parent_id = ? ORDER BY rowid",
      [task.id],
    );
    for (const subtask of subtasks) {
      await write(
        message,
        "INSERT INTO tasks (id, title, notes, priority, parent_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
        [
          crypto.randomUUID(),
          subtask.title,
          subtask.notes,
          subtask.priority,
          nextId,
          timestamp,
          timestamp,
        ],
      );
    }
  }

  return {
    async listWorkspaces() {
      return [{ ...LOCAL_WORKSPACE }];
    },

    async listDocuments() {
      // rowid follows insertion order, so this is newest first even when two
      // documents share a timestamp.
      const rows = await db.select<DocumentRow>(
        `SELECT ${DOCUMENT_COLUMNS} FROM documents WHERE deleted_at IS NULL ORDER BY rowid DESC`,
      );
      return rows.map(toDocument);
    },

    async createDocument({ id, folderId = null }) {
      const message = "Could not create the document.";
      const timestamp = now();
      // The driver's connections do not all enforce foreign keys, so check
      // that the folder exists here.
      if (folderId) await one(message, "folders", "id", folderId);
      await write(
        message,
        "INSERT INTO documents (id, content, folder_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
        [
          id,
          JSON.stringify(createEmptyDocument()),
          folderId,
          timestamp,
          timestamp,
        ],
      );
      return toDocument(
        await one<DocumentRow>(message, "documents", DOCUMENT_COLUMNS, id),
      );
    },

    async createFileDocument({ id, folderId = null, title, file, text }) {
      const message = "Could not add the file.";
      if (folderId) await one(message, "folders", "id", folderId);
      const timestamp = now();
      await write(
        message,
        "INSERT INTO documents (id, title, type, content, folder_id, file_stored_name, file_original_name, file_size, file_kind, file_text, created_at, updated_at) VALUES (?, ?, 'file', ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        [
          id,
          title,
          JSON.stringify(createEmptyDocument()),
          folderId,
          file.storedName,
          file.originalName,
          file.size,
          file.kind,
          text,
          timestamp,
          timestamp,
        ],
      );
      return toDocument(
        await one<DocumentRow>(message, "documents", DOCUMENT_COLUMNS, id),
      );
    },

    async listStoredFileNames() {
      const rows = await db.select<{ file_stored_name: string }>(
        "SELECT file_stored_name FROM documents WHERE file_stored_name IS NOT NULL",
      );
      return rows.map((row) => row.file_stored_name);
    },

    async renameDocument(id, title) {
      const message = "Could not rename the document.";
      await write(
        message,
        "UPDATE documents SET title = ?, updated_at = ? WHERE id = ?",
        [title, now(), id],
      );
      return toDocument(
        await one<DocumentRow>(message, "documents", DOCUMENT_COLUMNS, id),
      );
    },

    async organizeDocument(id, change) {
      const message = "Could not update the document.";
      // Filing a document is not editing it, so updated_at is left alone.
      const assignments: string[] = [];
      const params: SqlValue[] = [];
      if (change.favorite !== undefined) {
        assignments.push("favorite = ?");
        params.push(change.favorite ? 1 : 0);
      }
      if (change.folderId !== undefined) {
        if (change.folderId)
          await one(message, "folders", "id", change.folderId);
        assignments.push("folder_id = ?");
        params.push(change.folderId);
      }
      if (change.autoTrash !== undefined) {
        assignments.push("auto_trash = ?");
        params.push(change.autoTrash ? 1 : 0);
      }
      if (assignments.length > 0) {
        await write(
          message,
          `UPDATE documents SET ${assignments.join(", ")} WHERE id = ?`,
          [...params, id],
        );
      }
      return toDocument(
        await one<DocumentRow>(message, "documents", DOCUMENT_COLUMNS, id),
      );
    },

    async listGoals() {
      const [rows, links] = await Promise.all([
        db.select<GoalRow>(
          `SELECT ${GOAL_COLUMNS} FROM goals ORDER BY created_at, rowid`,
        ),
        db.select<{ goal_id: string; kind: string; target_id: string }>(
          "SELECT goal_id, kind, target_id FROM goal_links ORDER BY kind, target_id",
        ),
      ]);
      return rows.map((row) => toGoal(row, links));
    },

    async createGoal(input) {
      const message = "Could not add the goal.";
      await write(
        message,
        `INSERT INTO goals (${GOAL_COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          input.id,
          input.title,
          input.notes,
          input.targetDate,
          input.measure?.current ?? null,
          input.measure?.target ?? null,
          input.measure?.unit ?? null,
          input.achievedAt ?? null,
          input.createdAt ?? now(),
        ],
      );
      return loadGoal(message, input.id);
    },

    async updateGoal(id, change) {
      const message = "Could not save the goal.";
      await one(message, "goals", "id", id);
      const assignments: string[] = [];
      const params: SqlValue[] = [];
      const set = (column: string, value: SqlValue) => {
        assignments.push(`${column} = ?`);
        params.push(value);
      };
      if (change.title !== undefined) set("title", change.title);
      if (change.notes !== undefined) set("notes", change.notes);
      if (change.targetDate !== undefined)
        set("target_date", change.targetDate);
      if (change.measure !== undefined) {
        set("measure_current", change.measure?.current ?? null);
        set("measure_target", change.measure?.target ?? null);
        set("measure_unit", change.measure?.unit ?? null);
      }
      if (change.achievedAt !== undefined)
        set("achieved_at", change.achievedAt);
      if (assignments.length > 0) {
        await write(
          message,
          `UPDATE goals SET ${assignments.join(", ")} WHERE id = ?`,
          [...params, id],
        );
      }
      return loadGoal(message, id);
    },

    async deleteGoal(id) {
      const message = "Could not delete the goal.";
      await write(message, "DELETE FROM goal_links WHERE goal_id = ?", [id]);
      await write(message, "DELETE FROM goals WHERE id = ?", [id]);
    },

    async linkGoal(goalId, { kind, targetId }) {
      const message = "Could not link the goal.";
      await one(message, "goals", "id", goalId);
      await write(
        message,
        "INSERT OR IGNORE INTO goal_links (goal_id, kind, target_id) VALUES (?, ?, ?)",
        [goalId, kind, targetId],
      );
    },

    async unlinkGoal(goalId, { kind, targetId }) {
      await write(
        "Could not unlink the goal.",
        "DELETE FROM goal_links WHERE goal_id = ? AND kind = ? AND target_id = ?",
        [goalId, kind, targetId],
      );
    },

    async listJournal() {
      const rows = await db.select<{
        date: string;
        mood: number | null;
        text: string;
        updated_at: string;
      }>(
        "SELECT date, mood, text, updated_at FROM journal_entries WHERE text != '' OR mood IS NOT NULL ORDER BY date DESC",
      );
      return rows.map(
        (row): JournalSummary => ({
          date: row.date,
          mood: row.mood as JournalMood | null,
          text: row.text,
          updatedAt: row.updated_at,
        }),
      );
    },

    async getJournalEntry(_workspaceId, date) {
      const [row] = await db.select<{
        content: string;
        mood: number | null;
      }>("SELECT content, mood FROM journal_entries WHERE date = ?", [date]);
      if (!row) return null;
      let parsed: ReturnType<typeof parseDocument>;
      try {
        parsed = parseDocument(JSON.parse(row.content));
      } catch {
        parsed = { ok: false, reason: "invalid" };
      }
      if (!parsed.ok) throw new Error("Could not open the journal entry.");
      return {
        date,
        mood: row.mood as JournalMood | null,
        content: parsed.document,
      };
    },

    async saveJournalEntry({ date, content, mood }) {
      const message = "Could not save the journal entry.";
      const timestamp = now();
      const [existing] = await db.select<{ date: string }>(
        "SELECT date FROM journal_entries WHERE date = ?",
        [date],
      );
      if (!existing) {
        const start = content ?? createEmptyDocument();
        await write(
          message,
          "INSERT INTO journal_entries (date, content, text, mood, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
          [
            date,
            JSON.stringify(start),
            documentToPlainText(start),
            mood ?? null,
            timestamp,
            timestamp,
          ],
        );
      } else {
        const assignments = ["updated_at = ?"];
        const params: SqlValue[] = [timestamp];
        if (content !== undefined) {
          assignments.push("content = ?", "text = ?");
          params.push(JSON.stringify(content), documentToPlainText(content));
        }
        if (mood !== undefined) {
          assignments.push("mood = ?");
          params.push(mood);
        }
        await write(
          message,
          `UPDATE journal_entries SET ${assignments.join(", ")} WHERE date = ?`,
          [...params, date],
        );
      }
      const [row] = await db.select<{
        mood: number | null;
        text: string;
        updated_at: string;
      }>("SELECT mood, text, updated_at FROM journal_entries WHERE date = ?", [
        date,
      ]);
      if (!row) throw new Error(message);
      return {
        date,
        mood: row.mood as JournalMood | null,
        text: row.text,
        updatedAt: row.updated_at,
      };
    },

    async deleteJournalEntry(_workspaceId, date) {
      await write(
        "Could not delete the journal entry.",
        "DELETE FROM journal_entries WHERE date = ?",
        [date],
      );
    },

    async listHabits() {
      const rows = await db.select<HabitRow>(
        `SELECT ${HABIT_COLUMNS} FROM habits ORDER BY created_at, rowid`,
      );
      return rows.map(toHabit);
    },

    async createHabit({ id, name, days, color, createdAt }) {
      const message = "Could not add the habit.";
      await write(
        message,
        "INSERT INTO habits (id, name, days, color, created_at) VALUES (?, ?, ?, ?, ?)",
        [id, name, JSON.stringify(days), color, createdAt ?? now()],
      );
      return toHabit(await one<HabitRow>(message, "habits", HABIT_COLUMNS, id));
    },

    async updateHabit(id, { name, days, color }) {
      const message = "Could not save the habit.";
      await one<HabitRow>(message, "habits", HABIT_COLUMNS, id);
      await write(
        message,
        "UPDATE habits SET name = ?, days = ?, color = ? WHERE id = ?",
        [name, JSON.stringify(days), color, id],
      );
      return toHabit(await one<HabitRow>(message, "habits", HABIT_COLUMNS, id));
    },

    async deleteHabit(id) {
      const message = "Could not delete the habit.";
      await write(message, "DELETE FROM habit_checks WHERE habit_id = ?", [id]);
      await write(message, "DELETE FROM habits WHERE id = ?", [id]);
    },

    async listHabitChecks(_workspaceId, from, to) {
      const rows = await db.select<{ habit_id: string; date: string }>(
        "SELECT habit_id, date FROM habit_checks WHERE date BETWEEN ? AND ? ORDER BY date, habit_id",
        [from, to],
      );
      return rows.map((row) => ({ habitId: row.habit_id, date: row.date }));
    },

    async setHabitCheck(habitId, date, done) {
      const message = "Could not save the habit.";
      await one<HabitRow>(message, "habits", HABIT_COLUMNS, habitId);
      await write(
        message,
        done
          ? "INSERT OR IGNORE INTO habit_checks (habit_id, date) VALUES (?, ?)"
          : "DELETE FROM habit_checks WHERE habit_id = ? AND date = ?",
        [habitId, date],
      );
    },

    async listCalendarFeeds() {
      const rows = await db.select<FeedRow>(
        `SELECT ${FEED_COLUMNS} FROM calendar_feeds ORDER BY created_at, rowid`,
      );
      return rows.map(toFeed);
    },

    async createCalendarFeed({ id, name, url, color }) {
      const message = "Could not add the calendar.";
      await write(
        message,
        "INSERT INTO calendar_feeds (id, name, url, color, created_at) VALUES (?, ?, ?, ?, ?)",
        [id, name, url, color, now()],
      );
      return toFeed(
        await one<FeedRow>(message, "calendar_feeds", FEED_COLUMNS, id),
      );
    },

    async updateCalendarFeed(id, change) {
      const message = "Could not save the calendar.";
      const current = toFeed(
        await one<FeedRow>(message, "calendar_feeds", FEED_COLUMNS, id),
      );
      await write(
        message,
        "UPDATE calendar_feeds SET name = ?, url = ?, color = ? WHERE id = ?",
        [
          change.name ?? current.name,
          change.url ?? current.url,
          change.color ?? current.color,
          id,
        ],
      );
      return toFeed(
        await one<FeedRow>(message, "calendar_feeds", FEED_COLUMNS, id),
      );
    },

    async recordCalendarSync(id, result) {
      const message = "Could not save the calendar.";
      if (result.events) {
        await write(
          message,
          "UPDATE calendar_feeds SET events = ?, synced_at = ?, error = NULL WHERE id = ?",
          [JSON.stringify(result.events), result.syncedAt, id],
        );
      } else {
        await write(
          message,
          "UPDATE calendar_feeds SET synced_at = ?, error = ? WHERE id = ?",
          [result.syncedAt, result.error, id],
        );
      }
      return toFeed(
        await one<FeedRow>(message, "calendar_feeds", FEED_COLUMNS, id),
      );
    },

    async deleteCalendarFeed(id) {
      await write(
        "Could not remove the calendar.",
        "DELETE FROM calendar_feeds WHERE id = ?",
        [id],
      );
    },

    async listFolders() {
      return db.select<Folder>(
        `SELECT ${FOLDER_COLUMNS} FROM folders ORDER BY rowid`,
      );
    },

    async createFolder({ id, name }) {
      const message = "Could not create the folder.";
      const timestamp = now();
      await write(
        message,
        "INSERT INTO folders (id, name, created_at, updated_at) VALUES (?, ?, ?, ?)",
        [id, name, timestamp, timestamp],
      );
      return one<Folder>(message, "folders", FOLDER_COLUMNS, id);
    },

    async renameFolder(id, name) {
      const message = "Could not rename the folder.";
      await write(
        message,
        "UPDATE folders SET name = ?, updated_at = ? WHERE id = ?",
        [name, now(), id],
      );
      return one<Folder>(message, "folders", FOLDER_COLUMNS, id);
    },

    async deleteFolder(id) {
      const message = "Could not delete the folder.";
      // Take its documents out first, so none points at a missing folder.
      await write(
        message,
        "UPDATE documents SET folder_id = NULL WHERE folder_id = ?",
        [id],
      );
      await write(message, "DELETE FROM folders WHERE id = ?", [id]);
    },

    async getDocumentContent(id) {
      const message = "Could not open the document.";
      const row = await one<{ content: string }>(
        message,
        "documents",
        "content",
        id,
      );
      try {
        return JSON.parse(row.content);
      } catch {
        throw new Error(message);
      }
    },

    async saveDocumentContent(id, content) {
      const message = "Could not save the document.";
      // An imported file has no content of its own to save.
      const [row] = await db.select<{ type: string }>(
        "SELECT type FROM documents WHERE id = ?",
        [id],
      );
      if (row?.type !== "text") throw new Error(message);
      await write(
        message,
        "UPDATE documents SET content = ?, updated_at = ? WHERE id = ?",
        [JSON.stringify(content), now(), id],
      );
      return toDocument(
        await one<DocumentRow>(message, "documents", DOCUMENT_COLUMNS, id),
      );
    },

    async trashDocument(id) {
      const message = "Could not move the document to the trash.";
      await one(message, "documents", "id", id);
      // Trashing twice keeps the first time, so the 30 days do not restart.
      await write(
        message,
        "UPDATE documents SET deleted_at = coalesce(deleted_at, ?) WHERE id = ?",
        [now(), id],
      );
    },

    async listTrash() {
      const rows = await db.select<TrashedRow>(
        `SELECT ${DOCUMENT_COLUMNS}, deleted_at FROM documents WHERE deleted_at IS NOT NULL ORDER BY deleted_at DESC, rowid DESC`,
      );
      return rows.map(toTrashed);
    },

    async restoreDocument(id) {
      const message = "Could not restore the document.";
      await write(
        message,
        "UPDATE documents SET deleted_at = NULL, auto_trash = 0 WHERE id = ?",
        [id],
      );
      return toDocument(
        await one<DocumentRow>(message, "documents", DOCUMENT_COLUMNS, id),
      );
    },

    async deleteDocumentForever(id) {
      const message = "Could not delete the document.";
      const [row] = await db.select<{ id: string }>(
        "SELECT id FROM documents WHERE id = ? AND deleted_at IS NOT NULL",
        [id],
      );
      // Only what is already in the trash can be deleted for good.
      if (!row) throw new Error(message);
      // Links first, so none is left pointing at a missing document.
      await write(message, "DELETE FROM document_links WHERE document_id = ?", [
        id,
      ]);
      await write(message, "DELETE FROM documents WHERE id = ?", [id]);
    },

    async emptyTrash(_workspaceId, options = {}) {
      const message = "Could not empty the trash.";
      const trashed = options.deletedBefore
        ? "deleted_at IS NOT NULL AND deleted_at < ?"
        : "deleted_at IS NOT NULL";
      await write(
        message,
        `DELETE FROM document_links WHERE document_id IN (SELECT id FROM documents WHERE ${trashed})`,
        options.deletedBefore ? [options.deletedBefore] : [],
      );
      if (options.deletedBefore) {
        await write(
          message,
          "DELETE FROM documents WHERE deleted_at IS NOT NULL AND deleted_at < ?",
          [options.deletedBefore],
        );
      } else {
        await write(
          message,
          "DELETE FROM documents WHERE deleted_at IS NOT NULL",
          [],
        );
      }
    },

    async listDocumentLinks() {
      const rows = await db.select<{
        document_id: string;
        kind: string;
        target_id: string;
      }>(
        "SELECT l.document_id, l.kind, l.target_id FROM document_links l JOIN documents d ON d.id = l.document_id WHERE d.deleted_at IS NULL ORDER BY l.rowid",
      );
      return rows.map((row) => ({
        documentId: row.document_id,
        kind: row.kind as LinkKind,
        targetId: row.target_id,
      }));
    },

    async linkDocument(link: DocumentLink) {
      const message = "Could not link the document.";
      const [document] = await db.select<{ id: string }>(
        "SELECT id FROM documents WHERE id = ? AND deleted_at IS NULL",
        [link.documentId],
      );
      if (!document) throw new Error(message);
      const table = { task: "tasks", event: "events", exam: "exams" }[
        link.kind
      ];
      if (!table) throw new Error(message);
      await one(message, table, "id", link.targetId);
      await write(
        message,
        "INSERT OR IGNORE INTO document_links (document_id, kind, target_id, created_at) VALUES (?, ?, ?, ?)",
        [link.documentId, link.kind, link.targetId, now()],
      );
    },

    async unlinkDocument(link: DocumentLink) {
      await write(
        "Could not remove the link.",
        "DELETE FROM document_links WHERE document_id = ? AND kind = ? AND target_id = ?",
        [link.documentId, link.kind, link.targetId],
      );
    },

    async unsentReminders(keys) {
      if (keys.length === 0) return [];
      const sent = await db.select<{ key: string }>(
        `SELECT key FROM sent_reminders WHERE key IN (${keys.map(() => "?").join(", ")})`,
        keys,
      );
      const done = new Set(sent.map((row) => row.key));
      return keys.filter((key) => !done.has(key));
    },

    async markRemindersSent(keys) {
      const message = "Could not record the reminder.";
      const timestamp = now();
      for (const key of keys) {
        await write(
          message,
          "INSERT OR IGNORE INTO sent_reminders (key, sent_at) VALUES (?, ?)",
          [key, timestamp],
        );
      }
      // Old records are not needed: a reminder is never due again.
      await write(message, "DELETE FROM sent_reminders WHERE sent_at < ?", [
        new Date(Date.now() - 90 * 86_400_000).toISOString(),
      ]);
    },

    async listDocumentTexts() {
      const rows = await db.select<{
        id: string;
        type: string;
        content: string;
        file_text: string | null;
      }>(
        "SELECT id, type, content, file_text FROM documents WHERE deleted_at IS NULL",
      );
      return rows.map((row) => {
        if (row.type === "file")
          return { id: row.id, text: row.file_text ?? "" };
        let parsed: ReturnType<typeof parseDocument> | undefined;
        try {
          parsed = parseDocument(JSON.parse(row.content));
        } catch {
          // Unreadable content simply has no words to find.
        }
        return {
          id: row.id,
          text: parsed?.ok ? documentToPlainText(parsed.document) : "",
        };
      });
    },

    async listTasks() {
      const rows = await db.select<TaskRow>(
        `SELECT ${TASK_COLUMNS} FROM tasks ORDER BY rowid`,
      );
      return rows.map(toTask);
    },

    async createTask({ id, workspaceId: _workspaceId, ...draft }) {
      const message = "Could not add the task.";
      const timestamp = now();
      // The driver's connections do not all enforce foreign keys, so check
      // the references here. A subtask's parent must itself be top-level.
      if (draft.projectId) {
        await one(message, "projects", "id", draft.projectId);
      }
      if (draft.examId) {
        await one(message, "exams", "id", draft.examId);
      }
      if (draft.parentId) {
        const parent = await one<{ parent_id: string | null }>(
          message,
          "tasks",
          "parent_id",
          draft.parentId,
        );
        if (parent.parent_id !== null) throw new Error(message);
      }
      await write(
        message,
        "INSERT INTO tasks (id, title, notes, priority, due_date, due_time, project_id, exam_id, parent_id, repeat, reminder, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        [
          id,
          draft.title,
          draft.notes,
          draft.priority,
          draft.dueDate,
          draft.dueTime,
          draft.projectId,
          draft.examId,
          draft.parentId,
          draft.repeat ? JSON.stringify(draft.repeat) : null,
          draft.reminder ?? null,
          timestamp,
          timestamp,
        ],
      );
      return toTask(await one<TaskRow>(message, "tasks", TASK_COLUMNS, id));
    },

    async updateTask(id, change) {
      const message = "Could not save the task.";
      const timestamp = now();
      // Only the fields that were passed change; null clears a field.
      const assignments: string[] = ["updated_at = ?"];
      const params: SqlValue[] = [timestamp];
      const columns = {
        title: "title",
        notes: "notes",
        priority: "priority",
        dueDate: "due_date",
        dueTime: "due_time",
        projectId: "project_id",
        examId: "exam_id",
        parentId: "parent_id",
        reminder: "reminder",
        status: "status",
      } as const;
      for (const [field, column] of Object.entries(columns)) {
        const value = change[field as keyof typeof columns];
        if (value !== undefined) {
          assignments.push(`${column} = ?`);
          params.push(value);
        }
      }
      if (change.repeat !== undefined) {
        assignments.push("repeat = ?");
        params.push(change.repeat ? JSON.stringify(change.repeat) : null);
      }
      if (change.status !== undefined) {
        assignments.push("completed_at = ?");
        params.push(change.status === "done" ? timestamp : null);
      }
      // Finishing a repeating task adds the next one, so note whether this
      // change is what finishes it.
      const before =
        change.status === "done"
          ? await one<TaskRow>(message, "tasks", TASK_COLUMNS, id)
          : undefined;
      if (change.projectId) {
        await one(message, "projects", "id", change.projectId);
      }
      if (change.examId) {
        await one(message, "exams", "id", change.examId);
      }
      if (change.parentId) {
        // Subtasks do not nest: the new parent must be top-level, and the
        // task must have no subtasks of its own.
        const parent = await one<{ parent_id: string | null }>(
          message,
          "tasks",
          "parent_id",
          change.parentId,
        );
        const [child] = await db.select<{ id: string }>(
          "SELECT id FROM tasks WHERE parent_id = ? LIMIT 1",
          [id],
        );
        if (parent.parent_id !== null || child || change.parentId === id) {
          throw new Error(message);
        }
      }
      await write(
        message,
        `UPDATE tasks SET ${assignments.join(", ")} WHERE id = ?`,
        [...params, id],
      );
      const saved = toTask(
        await one<TaskRow>(message, "tasks", TASK_COLUMNS, id),
      );
      if (
        before &&
        before.status !== "done" &&
        saved.repeat &&
        saved.parentId === null
      ) {
        await repeatTask(saved, message);
        return toTask(await one<TaskRow>(message, "tasks", TASK_COLUMNS, id));
      }
      return saved;
    },

    async deleteTask(id) {
      const message = "Could not delete the task.";
      // Links and subtasks first: if a later step fails, nothing is left
      // pointing at a missing task.
      await write(
        message,
        "DELETE FROM document_links WHERE kind = 'task' AND (target_id = ? OR target_id IN (SELECT id FROM tasks WHERE parent_id = ?))",
        [id, id],
      );
      // Time blocks for it are kept, no longer linked.
      await write(
        message,
        "UPDATE events SET task_id = NULL WHERE task_id = ? OR task_id IN (SELECT id FROM tasks WHERE parent_id = ?)",
        [id, id],
      );
      await write(message, "DELETE FROM tasks WHERE parent_id = ?", [id]);
      await write(message, "DELETE FROM tasks WHERE id = ?", [id]);
    },

    async listEvents() {
      const rows = await db.select<EventRow>(
        `SELECT ${EVENT_COLUMNS} FROM events ORDER BY rowid`,
      );
      return rows.map(toEvent);
    },

    async createEvent({ id, workspaceId: _workspaceId, ...draft }) {
      const message = "Could not add the event.";
      if (draft.taskId) await one(message, "tasks", "id", draft.taskId);
      if (draft.examId) await one(message, "exams", "id", draft.examId);
      const timestamp = now();
      await write(
        message,
        "INSERT INTO events (id, title, date, start_minute, end_minute, location, notes, color, repeat, reminder, task_id, exam_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        [
          id,
          draft.title,
          draft.date,
          draft.startMinute,
          draft.endMinute,
          draft.location,
          draft.notes,
          draft.color,
          draft.repeat ? JSON.stringify(draft.repeat) : null,
          draft.reminder ?? null,
          draft.taskId ?? null,
          draft.examId ?? null,
          timestamp,
          timestamp,
        ],
      );
      return toEvent(await one<EventRow>(message, "events", EVENT_COLUMNS, id));
    },

    async updateEvent(id, draft) {
      const message = "Could not save the event.";
      if (draft.taskId) await one(message, "tasks", "id", draft.taskId);
      if (draft.examId) await one(message, "exams", "id", draft.examId);
      await write(
        message,
        // Leaving repeat out keeps it; null makes the event a single one.
        `UPDATE events SET title = ?, date = ?, start_minute = ?, end_minute = ?, location = ?, notes = ?, color = ?,${
          draft.repeat === undefined ? "" : " repeat = ?,"
        }${draft.reminder === undefined ? "" : " reminder = ?,"}${
          draft.taskId === undefined ? "" : " task_id = ?,"
        }${draft.examId === undefined ? "" : " exam_id = ?,"} updated_at = ? WHERE id = ?`,
        [
          draft.title,
          draft.date,
          draft.startMinute,
          draft.endMinute,
          draft.location,
          draft.notes,
          draft.color,
          ...(draft.repeat === undefined
            ? []
            : [draft.repeat ? JSON.stringify(draft.repeat) : null]),
          ...(draft.reminder === undefined ? [] : [draft.reminder]),
          ...(draft.taskId === undefined ? [] : [draft.taskId]),
          ...(draft.examId === undefined ? [] : [draft.examId]),
          now(),
          id,
        ],
      );
      return toEvent(await one<EventRow>(message, "events", EVENT_COLUMNS, id));
    },

    async deleteEvent(id) {
      const message = "Could not delete the event.";
      await write(
        message,
        "DELETE FROM document_links WHERE kind = 'event' AND target_id = ?",
        [id],
      );
      await write(message, "DELETE FROM events WHERE id = ?", [id]);
    },

    async listExams() {
      const rows = await db.select<ExamRow>(
        `SELECT ${EXAM_COLUMNS} FROM exams ORDER BY rowid`,
      );
      return rows.map(toExam);
    },

    async createExam({ id, workspaceId: _workspaceId, ...draft }) {
      const message = "Could not add the exam.";
      const timestamp = now();
      await write(
        message,
        "INSERT INTO exams (id, subject, date, time, location, notes, reminder, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
        [
          id,
          draft.subject,
          draft.date,
          draft.time,
          draft.location,
          draft.notes,
          draft.reminder ?? null,
          timestamp,
          timestamp,
        ],
      );
      return toExam(await one<ExamRow>(message, "exams", EXAM_COLUMNS, id));
    },

    async updateExam(id, draft) {
      const message = "Could not save the exam.";
      await write(
        message,
        // Leaving reminder out keeps it.
        `UPDATE exams SET subject = ?, date = ?, time = ?, location = ?, notes = ?,${
          draft.reminder === undefined ? "" : " reminder = ?,"
        } updated_at = ? WHERE id = ?`,
        [
          draft.subject,
          draft.date,
          draft.time,
          draft.location,
          draft.notes,
          ...(draft.reminder === undefined ? [] : [draft.reminder]),
          now(),
          id,
        ],
      );
      return toExam(await one<ExamRow>(message, "exams", EXAM_COLUMNS, id));
    },

    async deleteExam(id) {
      const message = "Could not delete the exam.";
      // Unlink its tasks and documents first, so nothing is left pointing at
      // a missing exam.
      await write(
        message,
        "DELETE FROM document_links WHERE kind = 'exam' AND target_id = ?",
        [id],
      );
      await write(
        message,
        "UPDATE events SET exam_id = NULL WHERE exam_id = ?",
        [id],
      );
      await write(
        message,
        "UPDATE tasks SET exam_id = NULL WHERE exam_id = ?",
        [id],
      );
      await write(message, "DELETE FROM exams WHERE id = ?", [id]);
    },

    async listProjects() {
      const rows = await db.select<ProjectRow>(
        `SELECT ${PROJECT_COLUMNS} FROM projects ORDER BY rowid`,
      );
      return rows.map(toProject);
    },

    async createProject({ id, name, color }) {
      const message = "Could not create the project.";
      const timestamp = now();
      await write(
        message,
        "INSERT INTO projects (id, name, color, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
        [id, name, color, timestamp, timestamp],
      );
      return toProject(
        await one<ProjectRow>(message, "projects", PROJECT_COLUMNS, id),
      );
    },

    async updateProject(id, { name, color }) {
      const message = "Could not save the project.";
      await write(
        message,
        "UPDATE projects SET name = ?, color = ?, updated_at = ? WHERE id = ?",
        [name, color, now(), id],
      );
      return toProject(
        await one<ProjectRow>(message, "projects", PROJECT_COLUMNS, id),
      );
    },

    async deleteProject(id) {
      const message = "Could not delete the project.";
      // Free its tasks first, so none is left pointing at a missing project.
      await write(
        message,
        "UPDATE tasks SET project_id = NULL WHERE project_id = ?",
        [id],
      );
      await write(message, "DELETE FROM projects WHERE id = ?", [id]);
    },

    async listTimetables() {
      const rows = await db.select<TimetableRow>(
        `SELECT ${TIMETABLE_COLUMNS} FROM timetables ORDER BY rowid`,
      );
      return rows.map(toTimetable);
    },

    async createTimetable({ id, name, days, startHour, endHour }) {
      const message = "Could not create the timetable.";
      const timestamp = now();
      await write(
        message,
        "INSERT INTO timetables (id, name, days, start_hour, end_hour, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
        [
          id,
          name,
          JSON.stringify(days),
          startHour,
          endHour,
          timestamp,
          timestamp,
        ],
      );
      return toTimetable(
        await one<TimetableRow>(message, "timetables", TIMETABLE_COLUMNS, id),
      );
    },

    async updateTimetable(id, { name, days, startHour, endHour }) {
      const message = "Could not save the timetable.";
      await write(
        message,
        "UPDATE timetables SET name = ?, days = ?, start_hour = ?, end_hour = ?, updated_at = ? WHERE id = ?",
        [name, JSON.stringify(days), startHour, endHour, now(), id],
      );
      return toTimetable(
        await one<TimetableRow>(message, "timetables", TIMETABLE_COLUMNS, id),
      );
    },

    async deleteTimetable(id) {
      const message = "Could not delete the timetable.";
      // Entries first: if the second step fails, nothing is left orphaned.
      await write(
        message,
        "DELETE FROM timetable_entries WHERE timetable_id = ?",
        [id],
      );
      await write(message, "DELETE FROM timetables WHERE id = ?", [id]);
    },

    async listTimetableEntries(timetableId) {
      const rows = await db.select<EntryRow>(
        `SELECT ${ENTRY_COLUMNS} FROM timetable_entries WHERE timetable_id = ?`,
        [timetableId],
      );
      return rows.map(toEntry);
    },

    async createTimetableEntry({ id, timetableId, ...draft }) {
      const message = "Could not add the entry.";
      const timestamp = now();
      // The driver's connections do not all enforce foreign keys, so check
      // that the timetable exists here.
      await one(message, "timetables", "id", timetableId);
      await write(
        message,
        "INSERT INTO timetable_entries (id, timetable_id, title, day, start_minute, end_minute, location, color, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        [
          id,
          timetableId,
          draft.title,
          draft.day,
          draft.startMinute,
          draft.endMinute,
          draft.location,
          draft.color,
          timestamp,
          timestamp,
        ],
      );
      return toEntry(
        await one<EntryRow>(message, "timetable_entries", ENTRY_COLUMNS, id),
      );
    },

    async updateTimetableEntry(id, draft) {
      const message = "Could not save the entry.";
      await write(
        message,
        "UPDATE timetable_entries SET title = ?, day = ?, start_minute = ?, end_minute = ?, location = ?, color = ?, updated_at = ? WHERE id = ?",
        [
          draft.title,
          draft.day,
          draft.startMinute,
          draft.endMinute,
          draft.location,
          draft.color,
          now(),
          id,
        ],
      );
      return toEntry(
        await one<EntryRow>(message, "timetable_entries", ENTRY_COLUMNS, id),
      );
    },

    async deleteTimetableEntry(id) {
      await write(
        "Could not delete the entry.",
        "DELETE FROM timetable_entries WHERE id = ?",
        [id],
      );
    },
  };
}
