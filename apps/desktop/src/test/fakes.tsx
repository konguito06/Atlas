import {
  type AssistantAccess,
  type AssistantEngine,
  type AtlasData,
  type AtlasDocument,
  type CalendarAccess,
  type CalendarEvent,
  type CalendarFeed,
  createEmptyDocument,
  type DocumentLink,
  type DocumentSummary,
  documentToPlainText,
  type Exam,
  type FileAccess,
  type Folder,
  type Goal,
  type Habit,
  type HabitCheck,
  type ImportedFile,
  type JournalMood,
  type NotificationAccess,
  nextDueDate,
  type Project,
  parseDocument,
  type Task,
  type Timetable,
  type TimetableEntry,
  type TrashedDocument,
  toLocalDate,
} from "@atlas/core";
import { QueryClient } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import { App } from "../App";

export function documentNamed(
  title: string,
  id = title,
  extra: Partial<DocumentSummary> = {},
): DocumentSummary {
  return {
    id,
    title,
    type: "text",
    favorite: false,
    folderId: null,
    createdAt: "2026-11-13T10:00:00.000Z",
    updatedAt: "2026-11-13T10:00:00.000Z",
    ...extra,
  };
}

interface FakeSeed {
  documents?: DocumentSummary[];
  /** Documents already in the trash. */
  trash?: TrashedDocument[];
  links?: DocumentLink[];
  folders?: Folder[];
  /** Stored content by document id; anything missing is an empty document. */
  contents?: Record<string, unknown>;
  /** The words found in imported files, by document id. */
  fileTexts?: Record<string, string>;
  tasks?: Task[];
  exams?: Exam[];
  events?: CalendarEvent[];
  projects?: Project[];
  timetables?: Timetable[];
  entries?: TimetableEntry[];
  calendars?: CalendarFeed[];
  habits?: Habit[];
  habitChecks?: HabitCheck[];
  goals?: Goal[];
  journal?: Array<{
    date: string;
    mood: JournalMood | null;
    content: AtlasDocument;
  }>;
  /** Operations that should reject, to exercise error states. */
  failing?: Array<
    | "list"
    | "rename"
    | "saveTask"
    | "saveEntry"
    | "saveContent"
    | "saveExam"
    | "saveEvent"
    | "saveFolder"
  >;
}

/** A task for tests: only what matters to the test needs passing. */
export function taskNamed(title: string, extra: Partial<Task> = {}): Task {
  return {
    id: title,
    title,
    notes: "",
    status: "todo",
    priority: "none",
    dueDate: null,
    dueTime: null,
    projectId: null,
    examId: null,
    parentId: null,
    completedAt: null,
    createdAt: "2026-11-01T10:00:00.000Z",
    ...extra,
  };
}

/** An event for tests: timed when given a start and an end, else all day. */
export function eventNamed(
  title: string,
  date: string,
  startMinute: number | null = null,
  endMinute: number | null = null,
  extra: Partial<CalendarEvent> = {},
): CalendarEvent {
  return {
    id: title,
    title,
    date,
    startMinute,
    endMinute,
    location: "",
    notes: "",
    color: "blue",
    createdAt: "2026-11-01T10:00:00.000Z",
    ...extra,
  };
}

/** An exam for tests: a subject and a date, anything else on request. */
export function examNamed(
  subject: string,
  date: string,
  extra: Partial<Exam> = {},
): Exam {
  return {
    id: subject,
    subject,
    date,
    time: null,
    location: "",
    notes: "",
    createdAt: "2026-11-01T10:00:00.000Z",
    ...extra,
  };
}

/** Keeps everything in memory, behaving like the real data layer. */
export function createFakeData(seed: FakeSeed = {}): AtlasData {
  let documents = [...(seed.documents ?? [])];
  let trash = [...(seed.trash ?? [])];
  let links = [...(seed.links ?? [])];
  const sentReminders = new Set<string>();
  const unlinkWhere = (gone: (link: DocumentLink) => boolean) => {
    links = links.filter((link) => !gone(link));
  };
  let folders = [...(seed.folders ?? [])];
  const contents: Record<string, unknown> = { ...seed.contents };
  const fileTexts: Record<string, string> = { ...seed.fileTexts };
  let tasks = [...(seed.tasks ?? [])];
  let exams = [...(seed.exams ?? [])];
  let events = [...(seed.events ?? [])];
  let projects = [...(seed.projects ?? [])];
  let timetables = [...(seed.timetables ?? [])];
  let entries = [...(seed.entries ?? [])];
  let calendars = [...(seed.calendars ?? [])];
  let habits = [...(seed.habits ?? [])];
  let goals = [...(seed.goals ?? [])];
  const sortLinks = (goal: Goal): Goal => ({
    ...goal,
    links: [...goal.links].sort(
      (a, b) =>
        a.kind.localeCompare(b.kind) || a.targetId.localeCompare(b.targetId),
    ),
  });
  const findGoal = (id: string) => {
    const goal = goals.find((each) => each.id === id);
    if (!goal) throw new Error("Could not save the goal.");
    return goal;
  };
  const replaceGoal = (saved: Goal) => {
    goals = goals.map((each) =>
      each.id === saved.id ? sortLinks(saved) : each,
    );
    return findGoal(saved.id);
  };
  let habitChecks = [...(seed.habitChecks ?? [])];
  let journal = (seed.journal ?? []).map((entry) => ({
    ...entry,
    updatedAt: new Date().toISOString(),
  }));
  const failing = seed.failing ?? [];

  return {
    listWorkspaces: async () => [{ id: "workspace-1", name: "Personal" }],
    listDocuments: async () => {
      if (failing.includes("list")) {
        throw new Error("Could not load your documents.");
      }
      return documents;
    },
    createDocument: async ({ id, folderId = null }) => {
      const created = documentNamed("", id, { folderId });
      documents = [created, ...documents];
      return created;
    },
    createFileDocument: async ({ id, title, folderId = null, file, text }) => {
      const created = documentNamed(title, id, {
        type: "file",
        folderId,
        file,
      });
      documents = [created, ...documents];
      fileTexts[id] = text;
      return created;
    },
    listStoredFileNames: async () =>
      [...documents, ...trash].flatMap((document) =>
        document.file ? [document.file.storedName] : [],
      ),
    renameDocument: async (id, title) => {
      if (failing.includes("rename")) {
        throw new Error("Could not rename the document.");
      }
      const current = documents.find((document) => document.id === id);
      if (!current) throw new Error("Could not rename the document.");
      const renamed = { ...current, title };
      documents = documents.map((document) =>
        document.id === id ? renamed : document,
      );
      return renamed;
    },
    organizeDocument: async (id, change) => {
      const current = documents.find((document) => document.id === id);
      if (!current) throw new Error("Could not update the document.");
      const { autoTrash, ...rest } = change;
      const saved: DocumentSummary = { ...current, ...rest };
      if (autoTrash === true) saved.autoTrash = true;
      if (autoTrash === false) delete saved.autoTrash;
      documents = documents.map((document) =>
        document.id === id ? saved : document,
      );
      return saved;
    },
    listJournal: async () =>
      journal
        .map((entry) => ({
          date: entry.date,
          mood: entry.mood,
          text: documentToPlainText(entry.content),
          updatedAt: entry.updatedAt,
        }))
        .filter((entry) => entry.text !== "" || entry.mood !== null)
        .sort((a, b) => b.date.localeCompare(a.date)),
    getJournalEntry: async (_workspace, date) => {
      const entry = journal.find((each) => each.date === date);
      return entry
        ? { date: entry.date, mood: entry.mood, content: entry.content }
        : null;
    },
    saveJournalEntry: async ({ date, content, mood }) => {
      const current = journal.find((each) => each.date === date) ?? {
        date,
        mood: null,
        content: createEmptyDocument(),
        updatedAt: "",
      };
      const saved = {
        ...current,
        ...(content ? { content } : {}),
        ...(mood !== undefined ? { mood } : {}),
        updatedAt: new Date().toISOString(),
      };
      journal = [...journal.filter((each) => each.date !== date), saved];
      return {
        date,
        mood: saved.mood,
        text: documentToPlainText(saved.content),
        updatedAt: saved.updatedAt,
      };
    },
    deleteJournalEntry: async (_workspace, date) => {
      journal = journal.filter((each) => each.date !== date);
    },
    listGoals: async () => goals,
    createGoal: async ({
      workspaceId: _workspace,
      createdAt,
      achievedAt,
      ...draft
    }) => {
      const goal: Goal = {
        ...draft,
        links: [],
        achievedAt: achievedAt ?? null,
        createdAt: createdAt ?? new Date().toISOString(),
      };
      goals = [...goals, goal];
      return goal;
    },
    updateGoal: async (id, change) =>
      replaceGoal({ ...findGoal(id), ...change }),
    deleteGoal: async (id) => {
      goals = goals.filter((goal) => goal.id !== id);
    },
    linkGoal: async (goalId, link) => {
      const goal = findGoal(goalId);
      if (
        !goal.links.some(
          (each) => each.kind === link.kind && each.targetId === link.targetId,
        )
      ) {
        replaceGoal({ ...goal, links: [...goal.links, link] });
      }
    },
    unlinkGoal: async (goalId, link) => {
      const goal = findGoal(goalId);
      replaceGoal({
        ...goal,
        links: goal.links.filter(
          (each) =>
            !(each.kind === link.kind && each.targetId === link.targetId),
        ),
      });
    },
    listHabits: async () => habits,
    createHabit: async ({ workspaceId: _workspace, createdAt, ...input }) => {
      const habit: Habit = {
        ...input,
        createdAt: createdAt ?? new Date().toISOString(),
      };
      habits = [...habits, habit];
      return habit;
    },
    updateHabit: async (id, draft) => {
      const current = habits.find((habit) => habit.id === id);
      if (!current) throw new Error("Could not save the habit.");
      const saved = { ...current, ...draft };
      habits = habits.map((habit) => (habit.id === id ? saved : habit));
      return saved;
    },
    deleteHabit: async (id) => {
      habits = habits.filter((habit) => habit.id !== id);
      habitChecks = habitChecks.filter((check) => check.habitId !== id);
    },
    listHabitChecks: async (_workspace, from, to) =>
      habitChecks.filter((check) => check.date >= from && check.date <= to),
    setHabitCheck: async (habitId, date, done) => {
      if (!habits.some((habit) => habit.id === habitId)) {
        throw new Error("Could not save the habit.");
      }
      habitChecks = habitChecks.filter(
        (check) => !(check.habitId === habitId && check.date === date),
      );
      if (done) habitChecks = [...habitChecks, { habitId, date }];
    },
    listCalendarFeeds: async () => calendars,
    createCalendarFeed: async ({ workspaceId: _workspace, ...input }) => {
      const feed: CalendarFeed = {
        ...input,
        events: [],
        syncedAt: null,
        error: null,
        createdAt: new Date().toISOString(),
      };
      calendars = [...calendars, feed];
      return feed;
    },
    updateCalendarFeed: async (id, change) => {
      const current = calendars.find((feed) => feed.id === id);
      if (!current) throw new Error("Could not save the calendar.");
      const saved = { ...current, ...change };
      calendars = calendars.map((feed) => (feed.id === id ? saved : feed));
      return saved;
    },
    recordCalendarSync: async (id, result) => {
      const current = calendars.find((feed) => feed.id === id);
      if (!current) throw new Error("Could not save the calendar.");
      const saved = result.events
        ? {
            ...current,
            events: result.events,
            syncedAt: result.syncedAt,
            error: null,
          }
        : { ...current, syncedAt: result.syncedAt, error: result.error };
      calendars = calendars.map((feed) => (feed.id === id ? saved : feed));
      return saved;
    },
    deleteCalendarFeed: async (id) => {
      calendars = calendars.filter((feed) => feed.id !== id);
    },
    listFolders: async () => folders,
    createFolder: async ({ id, name }) => {
      if (failing.includes("saveFolder")) {
        throw new Error("Could not create the folder.");
      }
      const created = { id, name };
      folders = [...folders, created];
      return created;
    },
    renameFolder: async (id, name) => {
      if (failing.includes("saveFolder")) {
        throw new Error("Could not rename the folder.");
      }
      const saved = { id, name };
      folders = folders.map((folder) => (folder.id === id ? saved : folder));
      return saved;
    },
    deleteFolder: async (id) => {
      folders = folders.filter((folder) => folder.id !== id);
      documents = documents.map((document) =>
        document.folderId === id ? { ...document, folderId: null } : document,
      );
      trash = trash.map((document) =>
        document.folderId === id ? { ...document, folderId: null } : document,
      );
    },
    getDocumentContent: async (id) => contents[id] ?? createEmptyDocument(),
    saveDocumentContent: async (id, content) => {
      const current = documents.find((document) => document.id === id);
      if (current?.type !== "text" || failing.includes("saveContent")) {
        throw new Error("Could not save the document.");
      }
      contents[id] = content;
      return current;
    },
    listDocumentTexts: async () =>
      documents.map(({ id, type }) => {
        if (type === "file") return { id, text: fileTexts[id] ?? "" };
        const parsed = parseDocument(contents[id] ?? createEmptyDocument());
        return {
          id,
          text: parsed.ok ? documentToPlainText(parsed.document) : "",
        };
      }),
    trashDocument: async (id) => {
      const current = documents.find((document) => document.id === id);
      if (!current) {
        if (trash.some((document) => document.id === id)) return;
        throw new Error("Could not move the document to the trash.");
      }
      documents = documents.filter((document) => document.id !== id);
      trash = [{ ...current, deletedAt: new Date().toISOString() }, ...trash];
    },
    listTrash: async () => trash,
    restoreDocument: async (id) => {
      const current = trash.find((document) => document.id === id);
      if (!current) throw new Error("Could not restore the document.");
      const {
        deletedAt: _deletedAt,
        autoTrash: _autoTrash,
        ...restored
      } = current;
      trash = trash.filter((document) => document.id !== id);
      documents = [restored, ...documents];
      return restored;
    },
    deleteDocumentForever: async (id) => {
      if (!trash.some((document) => document.id === id)) {
        throw new Error("Could not delete the document.");
      }
      trash = trash.filter((document) => document.id !== id);
      delete contents[id];
      unlinkWhere((link) => link.documentId === id);
    },
    emptyTrash: async (_workspaceId, { deletedBefore } = {}) => {
      const kept = deletedBefore
        ? trash.filter((document) => document.deletedAt >= deletedBefore)
        : [];
      const gone = new Set(
        trash.filter((document) => !kept.includes(document)).map((d) => d.id),
      );
      trash = kept;
      unlinkWhere((link) => gone.has(link.documentId));
    },
    unsentReminders: async (keys) =>
      keys.filter((key) => !sentReminders.has(key)),
    markRemindersSent: async (keys) => {
      for (const key of keys) sentReminders.add(key);
    },
    listDocumentLinks: async () =>
      links.filter((link) =>
        documents.some((document) => document.id === link.documentId),
      ),
    linkDocument: async (link) => {
      const target = { task: tasks, event: events, exam: exams }[link.kind];
      if (
        !documents.some((document) => document.id === link.documentId) ||
        !target.some((item) => item.id === link.targetId)
      ) {
        throw new Error("Could not link the document.");
      }
      if (
        !links.some(
          (other) =>
            other.documentId === link.documentId &&
            other.kind === link.kind &&
            other.targetId === link.targetId,
        )
      ) {
        links = [...links, link];
      }
    },
    unlinkDocument: async (link) => {
      unlinkWhere(
        (other) =>
          other.documentId === link.documentId &&
          other.kind === link.kind &&
          other.targetId === link.targetId,
      );
    },

    listTasks: async () => tasks,
    createTask: async ({ id, workspaceId: _workspaceId, ...draft }) => {
      if (failing.includes("saveTask")) {
        throw new Error("Could not add the task.");
      }
      const created: Task = {
        id,
        ...draft,
        status: "todo",
        completedAt: null,
        createdAt: new Date().toISOString(),
      };
      tasks = [...tasks, created];
      return created;
    },
    updateTask: async (id, change) => {
      const current = tasks.find((task) => task.id === id);
      if (!current || failing.includes("saveTask")) {
        throw new Error("Could not save the task.");
      }
      if (change.parentId) {
        const parent = tasks.find((task) => task.id === change.parentId);
        if (
          !parent ||
          parent.parentId ||
          parent.id === id ||
          tasks.some((task) => task.parentId === id)
        ) {
          throw new Error("Could not save the task.");
        }
      }
      const saved: Task = {
        ...current,
        ...change,
        ...(change.status !== undefined && {
          completedAt:
            change.status === "done" ? new Date().toISOString() : null,
        }),
      };
      if (saved.repeat === null) delete saved.repeat;
      tasks = tasks.map((task) => (task.id === id ? saved : task));
      // Finishing a repeating task adds the next one, as the real data does.
      if (
        change.status === "done" &&
        current.status !== "done" &&
        saved.repeat &&
        saved.parentId === null
      ) {
        const due = nextDueDate(saved, toLocalDate(new Date()));
        const { repeat, ...finished } = saved;
        tasks = tasks.map((task) => (task.id === id ? finished : task));
        if (due) {
          const nextId = `${id}-next-${due}`;
          tasks = [
            ...tasks,
            {
              ...finished,
              id: nextId,
              status: "todo",
              completedAt: null,
              dueDate: due,
              repeat,
              repeatOf: id,
            },
            ...tasks
              .filter((task) => task.parentId === id)
              .map((task) => ({
                ...task,
                id: `${task.id}-next-${due}`,
                parentId: nextId,
                status: "todo" as const,
                completedAt: null,
                dueDate: null,
                dueTime: null,
              })),
          ];
        }
        return finished;
      }
      return saved;
    },
    deleteTask: async (id) => {
      const gone = new Set(
        tasks
          .filter((task) => task.id === id || task.parentId === id)
          .map((task) => task.id),
      );
      tasks = tasks.filter((task) => !gone.has(task.id));
      events = events.map((event) =>
        event.taskId && gone.has(event.taskId)
          ? { ...event, taskId: undefined }
          : event,
      );
      unlinkWhere((link) => link.kind === "task" && gone.has(link.targetId));
    },
    listEvents: async () => events,
    createEvent: async ({ id, workspaceId: _workspaceId, ...draft }) => {
      if (failing.includes("saveEvent")) {
        throw new Error("Could not add the event.");
      }
      const created = { id, ...draft, createdAt: new Date().toISOString() };
      events = [...events, created];
      return created;
    },
    updateEvent: async (id, draft) => {
      const current = events.find((event) => event.id === id);
      if (!current || failing.includes("saveEvent")) {
        throw new Error("Could not save the event.");
      }
      const saved = { ...current, ...draft };
      events = events.map((event) => (event.id === id ? saved : event));
      return saved;
    },
    deleteEvent: async (id) => {
      events = events.filter((event) => event.id !== id);
      unlinkWhere((link) => link.kind === "event" && link.targetId === id);
    },
    listExams: async () => exams,
    createExam: async ({ id, workspaceId: _workspaceId, ...draft }) => {
      if (failing.includes("saveExam")) {
        throw new Error("Could not add the exam.");
      }
      const created = { id, ...draft, createdAt: new Date().toISOString() };
      exams = [...exams, created];
      return created;
    },
    updateExam: async (id, draft) => {
      const current = exams.find((exam) => exam.id === id);
      if (!current || failing.includes("saveExam")) {
        throw new Error("Could not save the exam.");
      }
      const saved = { ...current, ...draft };
      exams = exams.map((exam) => (exam.id === id ? saved : exam));
      return saved;
    },
    deleteExam: async (id) => {
      exams = exams.filter((exam) => exam.id !== id);
      events = events.map((event) =>
        event.examId === id ? { ...event, examId: undefined } : event,
      );
      unlinkWhere((link) => link.kind === "exam" && link.targetId === id);
      tasks = tasks.map((task) =>
        task.examId === id ? { ...task, examId: null } : task,
      );
    },
    listProjects: async () => projects,
    createProject: async ({ id, name, color }) => {
      const created = { id, name, color };
      projects = [...projects, created];
      return created;
    },
    updateProject: async (id, draft) => {
      const saved = { id, ...draft };
      projects = projects.map((project) =>
        project.id === id ? saved : project,
      );
      return saved;
    },
    deleteProject: async (id) => {
      projects = projects.filter((project) => project.id !== id);
      tasks = tasks.map((task) =>
        task.projectId === id ? { ...task, projectId: null } : task,
      );
    },

    listTimetables: async () => timetables,
    createTimetable: async ({ id, workspaceId: _workspaceId, ...settings }) => {
      const created = { id, ...settings };
      timetables = [...timetables, created];
      return created;
    },
    updateTimetable: async (id, settings) => {
      const saved = { id, ...settings };
      timetables = timetables.map((timetable) =>
        timetable.id === id ? saved : timetable,
      );
      return saved;
    },
    deleteTimetable: async (id) => {
      timetables = timetables.filter((timetable) => timetable.id !== id);
      entries = entries.filter((entry) => entry.timetableId !== id);
    },
    listTimetableEntries: async (timetableId) =>
      entries.filter((entry) => entry.timetableId === timetableId),
    createTimetableEntry: async (entry) => {
      if (failing.includes("saveEntry")) {
        throw new Error("Could not add the entry.");
      }
      entries = [...entries, entry];
      return entry;
    },
    updateTimetableEntry: async (id, draft) => {
      const current = entries.find((entry) => entry.id === id);
      if (!current || failing.includes("saveEntry")) {
        throw new Error("Could not save the entry.");
      }
      const saved = { ...current, ...draft };
      entries = entries.map((entry) => (entry.id === id ? saved : entry));
      return saved;
    },
    deleteTimetableEntry: async (id) => {
      entries = entries.filter((entry) => entry.id !== id);
    },
  };
}

/**
 * A stand-in for the assistant's connection. It starts with a key saved
 * when given an engine, and without one otherwise.
 */
export function fakeAssistantAccess(
  engine?: AssistantEngine,
  { failing = false }: { failing?: boolean } = {},
): AssistantAccess & { savedKey?: string } {
  const access: AssistantAccess & { savedKey?: string } = {
    savedKey: engine ? "a saved key" : undefined,
    hasKey: async () => access.savedKey !== undefined,
    saveKey: async (key) => {
      if (failing)
        throw new Error("The key could not be saved to the keychain.");
      access.savedKey = key;
    },
    removeKey: async () => {
      access.savedKey = undefined;
    },
    createEngine: () =>
      engine ?? {
        reply: async (_conversation, { onText }) => onText("Hello."),
      },
  };
  return access;
}

/**
 * Imported files kept in memory. `picks` are what the file chooser returns,
 * one list per time it is shown; `opened` and `removed` record the calls.
 */
export function fakeFileAccess(picks: ImportedFile[][] = []) {
  const opened: string[] = [];
  let kept: string[] | undefined;
  const access: FileAccess & {
    opened: string[];
    kept: () => string[] | undefined;
  } = {
    pick: async () => picks.shift() ?? [],
    url: async (storedName) => `https://files.test/${storedName}`,
    open: async (storedName) => {
      opened.push(storedName);
    },
    removeUnused: async (keep) => {
      kept = keep;
    },
    opened,
    kept: () => kept,
  };
  return access;
}

/**
 * Notifications kept in memory: `sent` records what was shown, and the
 * permission can start allowed or not.
 */
export function fakeNotifications(
  permission: "granted" | "denied" | "unknown" = "granted",
  answer: "granted" | "denied" = "granted",
) {
  let current = permission;
  const sent: Array<{ title: string; body: string }> = [];
  const access: NotificationAccess & { sent: typeof sent } = {
    permission: async () => current,
    request: async () => {
      current = answer;
      return current;
    },
    send: async (notification) => {
      sent.push(notification);
    },
    sent,
  };
  return access;
}

/**
 * Renders the whole app over the given data. Pass an engine for an app
 * whose assistant is connected, an access to control the connection, or
 * nothing for one whose assistant has no key yet.
 */
export function renderApp(
  data: AtlasData,
  assistant: AssistantEngine | AssistantAccess = fakeAssistantAccess(),
  files: FileAccess = fakeFileAccess(),
  notifications?: NotificationAccess,
  calendars?: CalendarAccess,
) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <App
      data={data}
      assistant={
        "reply" in assistant ? fakeAssistantAccess(assistant) : assistant
      }
      files={files}
      notifications={notifications}
      calendars={calendars}
      queryClient={queryClient}
    />,
  );
}

/** Calendar links that answer with the given iCal text, by link. */
export function fakeCalendarAccess(
  answers: Record<string, string | Error>,
): CalendarAccess & { fetched: string[] } {
  const fetched: string[] = [];
  return {
    fetched,
    async fetch(url) {
      fetched.push(url);
      const answer = answers[url];
      if (answer === undefined)
        throw new Error("The calendar could not be reached.");
      if (answer instanceof Error) throw answer;
      return answer;
    },
  };
}
