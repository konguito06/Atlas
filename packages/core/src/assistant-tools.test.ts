import { beforeEach, describe, expect, test } from "vitest";
import { createMemoryDatabase } from "../test-support/node-sqlite";
import type { ToolContext } from "./assistant-tool";
import { ASSISTANT_TOOLS } from "./assistant-tools";
import type { AtlasData } from "./data";
import {
  addDays,
  describeDueDate,
  formatLocalDate,
  toLocalDate,
} from "./dates";
import { documentToPlainText, parseDocument } from "./document";
import { markdownToDocument } from "./document-markdown";
import { createLocalAtlasData, LOCAL_WORKSPACE } from "./local/local-data";
import { migrate } from "./local/migrations";

// Each tool on its own, against a real database: what it tells the person
// before a change, and what the change does. How the engine asks and runs
// them is covered in assistant-engine.test.ts.

const today = "2026-11-13";
const workspaceId = LOCAL_WORKSPACE.id;
let data: AtlasData;
let context: ToolContext;

beforeEach(async () => {
  const database = createMemoryDatabase();
  await migrate(database);
  data = createLocalAtlasData(database);
  context = { data, workspaceId, today };
});

function toolNamed(name: string) {
  const found = ASSISTANT_TOOLS.find((tool) => tool.name === name);
  if (!found) throw new Error(`No tool ${name}`);
  return found;
}

/** What the person would be asked to allow. */
async function summary(name: string, input: unknown): Promise<string> {
  const tool = toolNamed(name);
  const summarize = tool.summary;
  if (!summarize) throw new Error(`${name} changes nothing`);
  return summarize(tool.input.parse(input), context);
}

/** Runs a tool as the engine would after approval. */
async function run(name: string, input: unknown): Promise<unknown> {
  const tool = toolNamed(name);
  return tool.run(tool.input.parse(input), context);
}

/** Both: the summary, then the change. */
async function use(name: string, input: unknown) {
  const said = await summary(name, input);
  const result = await run(name, input);
  return { said, result };
}

const day = (date: string) => formatLocalDate(date, today);

async function addTask(id: string, title: string, extra = {}) {
  return data.createTask({
    id,
    workspaceId,
    title,
    notes: "",
    priority: "none",
    dueDate: null,
    dueTime: null,
    projectId: null,
    examId: null,
    parentId: null,
    ...extra,
  });
}

describe("tasks and subtasks", () => {
  beforeEach(async () => {
    await data.createProject({
      id: "p1",
      workspaceId,
      name: "Thesis",
      color: "blue",
    });
    await data.createExam({
      id: "x1",
      workspaceId,
      subject: "Statistics",
      date: "2026-12-01",
      time: null,
      location: "",
      notes: "",
    });
    await addTask("t1", "Write chapter 2");
  });

  test("a subtask is added with its project and exam, named in the summary", async () => {
    const { said, result } = await use("create_task", {
      title: "Find sources",
      parentId: "t1",
      projectId: "p1",
      examId: "x1",
    });

    expect(said).toBe(
      "Add the subtask “Find sources”, as a subtask of “Write chapter 2”, in the project “Thesis”, for the exam “Statistics”",
    );
    expect(result).toMatchObject({ added: true, title: "Find sources" });
    const subtask = (await data.listTasks(workspaceId)).find(
      (task) => task.title === "Find sources",
    );
    expect(subtask).toMatchObject({
      parentId: "t1",
      projectId: "p1",
      examId: "x1",
    });
  });

  test("subtasks do not nest", async () => {
    await addTask("t2", "Outline", { parentId: "t1" });

    await expect(
      run("create_task", { title: "Deeper", parentId: "t2" }),
    ).rejects.toThrow("A subtask cannot have subtasks of its own.");
    await expect(
      run("update_task", { id: "t1", parentId: "t2" }),
    ).rejects.toThrow("A subtask cannot have subtasks of its own.");
    await addTask("t3", "Other");
    await expect(
      run("update_task", { id: "t1", parentId: "t3" }),
    ).rejects.toThrow("A task with subtasks cannot become a subtask.");
  });

  test("anything about a task can change, and the summary says what", async () => {
    await data.updateTask("t1", { projectId: "p1", examId: "x1" });

    const { said } = await use("update_task", {
      id: "t1",
      notes: "Use the new data",
      status: "doing",
      projectId: null,
      examId: null,
      dueDate: "2026-11-20",
    });

    expect(said).toBe(
      `Change “Write chapter 2”: replace its notes, make it due ${describeDueDate(
        "2026-11-20",
        today,
      )}, mark it as in progress, take it out of its project, unlink it from its exam`,
    );
    const [task] = await data.listTasks(workspaceId);
    expect(task).toMatchObject({
      notes: "Use the new data",
      status: "doing",
      projectId: null,
      examId: null,
      dueDate: "2026-11-20",
    });
  });

  test("deleting a task says how many subtasks go with it", async () => {
    await addTask("t2", "Outline", { parentId: "t1" });
    await addTask("t3", "Draft", { parentId: "t1" });

    const { said } = await use("delete_task", { id: "t1" });

    expect(said).toBe("Delete the task “Write chapter 2” and its 2 subtasks.");
    expect(await data.listTasks(workspaceId)).toEqual([]);
  });
});

describe("projects", () => {
  test("are added, changed and deleted, keeping their tasks", async () => {
    const { result } = await use("create_project", { name: "Garden" });
    const projectId = (result as { id: string }).id;
    await addTask("t1", "Plant tulips", { projectId });

    expect(
      await summary("update_project", {
        id: projectId,
        name: "Allotment",
        color: "green",
      }),
    ).toBe(
      "Change the project “Garden”: rename it to “Allotment”, make it green",
    );
    await run("update_project", {
      id: projectId,
      name: "Allotment",
      color: "green",
    });
    expect(await data.listProjects(workspaceId)).toMatchObject([
      { name: "Allotment", color: "green" },
    ]);

    expect(await summary("delete_project", { id: projectId })).toBe(
      "Delete the project “Allotment”; its 1 task will be kept without a project",
    );
    await run("delete_project", { id: projectId });
    expect(await data.listProjects(workspaceId)).toEqual([]);
    expect((await data.listTasks(workspaceId))[0]?.projectId).toBeNull();
  });
});

describe("exams", () => {
  beforeEach(async () => {
    await data.createExam({
      id: "x1",
      workspaceId,
      subject: "Statistics",
      date: "2026-12-01",
      time: "09:00",
      location: "Hall A",
      notes: "",
    });
  });

  test("can be moved and have their time removed", async () => {
    const { said } = await use("update_exam", {
      id: "x1",
      date: "2026-12-03",
      time: null,
    });

    expect(said).toBe(
      `Change the exam “Statistics”: move it to ${day("2026-12-03")}, remove its time`,
    );
    expect((await data.listExams(workspaceId))[0]).toMatchObject({
      date: "2026-12-03",
      time: null,
      location: "Hall A",
    });
  });

  test("are deleted, keeping their tasks", async () => {
    await addTask("t1", "Revise", { examId: "x1" });

    const { said } = await use("delete_exam", { id: "x1" });

    expect(said).toBe(
      `Delete the exam “Statistics” on ${day("2026-12-01")}; its 1 linked task will be kept.`,
    );
    expect(await data.listExams(workspaceId)).toEqual([]);
    expect((await data.listTasks(workspaceId))[0]?.examId).toBeNull();
  });
});

describe("events", () => {
  beforeEach(async () => {
    await data.createEvent({
      id: "e1",
      workspaceId,
      title: "Dentist",
      date: "2026-11-14",
      startMinute: 600,
      endMinute: 645,
      location: "",
      notes: "",
      color: "rose",
    });
  });

  test("can get new times, or last all day", async () => {
    expect(
      (
        await use("update_event", {
          id: "e1",
          startTime: "11:00",
          endTime: "11:30",
        })
      ).said,
    ).toBe(
      `Change the event “Dentist” on ${day("2026-11-14")}: make it 11:00 to 11:30`,
    );
    expect((await data.listEvents(workspaceId))[0]).toMatchObject({
      startMinute: 660,
      endMinute: 690,
    });

    await use("update_event", { id: "e1", allDay: true });
    expect((await data.listEvents(workspaceId))[0]).toMatchObject({
      startMinute: null,
      endMinute: null,
    });
  });

  test("an all-day event needs both times to become timed", async () => {
    await run("update_event", { id: "e1", allDay: true });

    await expect(
      run("update_event", { id: "e1", startTime: "09:00" }),
    ).rejects.toThrow();
  });

  test("are deleted after saying when they were", async () => {
    const { said } = await use("delete_event", { id: "e1" });

    expect(said).toBe(
      `Delete the event “Dentist” on ${day("2026-11-14")}, 10:00 to 10:45.`,
    );
    expect(await data.listEvents(workspaceId)).toEqual([]);
  });

  test("can run until midnight", async () => {
    await run("create_event", {
      title: "Party",
      date: "2026-11-20",
      startTime: "20:00",
      endTime: "24:00",
    });
    expect(
      (await data.listEvents(workspaceId)).find(
        (event) => event.title === "Party",
      ),
    ).toMatchObject({ startMinute: 1200, endMinute: 1440 });
  });
});

describe("timetables", () => {
  test("are built, listed, changed and deleted with their classes", async () => {
    const { said, result } = await use("create_timetable", { name: "Spring" });
    expect(said).toBe(
      "Add the timetable “Spring” (Mon, Tue, Wed, Thu, Fri, 8:00 to 20:00)",
    );
    const timetableId = (result as { id: string }).id;

    expect(
      (
        await use("create_timetable_class", {
          timetableId,
          title: "Physics",
          day: 2,
          startTime: "09:00",
          endTime: "10:30",
        })
      ).said,
    ).toBe("Add “Physics” to “Spring”, every Tuesday 09:00 to 10:30");

    const [listed] = (await run("list_timetables", {})) as Array<{
      classes: Array<{ id: string; day: string; start: string }>;
    }>;
    expect(listed?.classes).toMatchObject([{ day: "Tuesday", start: "09:00" }]);
    const classId = listed?.classes[0]?.id ?? "";

    expect(
      (
        await use("update_timetable_class", {
          id: classId,
          day: 4,
          location: "Lab 3",
        })
      ).said,
    ).toBe(
      "Change the class “Physics” on Tuesdays: move it to Thursdays, set the place to “Lab 3”",
    );
    expect((await data.listTimetableEntries(timetableId))[0]).toMatchObject({
      day: 4,
      location: "Lab 3",
      startMinute: 540,
    });

    expect(await summary("delete_timetable", { id: timetableId })).toBe(
      "Delete the timetable “Spring” and its 1 class.",
    );
    await run("delete_timetable", { id: timetableId });
    expect(await data.listTimetables(workspaceId)).toEqual([]);
  });

  test("a class can be deleted from every week", async () => {
    const timetable = await data.createTimetable({
      id: "tt",
      workspaceId,
      name: "Spring",
      days: [1, 2, 3, 4, 5],
      startHour: 8,
      endHour: 20,
    });
    await data.createTimetableEntry({
      id: "c1",
      timetableId: timetable.id,
      title: "Chemistry",
      day: 1,
      startMinute: 600,
      endMinute: 660,
      location: "",
      color: "blue",
    });

    const { said } = await use("delete_timetable_class", { id: "c1" });

    expect(said).toBe(
      "Delete the class “Chemistry” on Mondays, 10:00 to 11:00, from every week.",
    );
    expect(await data.listTimetableEntries("tt")).toEqual([]);
  });
});

describe("documents and folders", () => {
  async function textOf(documentId: string) {
    const parsed = parseDocument(await data.getDocumentContent(documentId));
    return parsed.ok ? documentToPlainText(parsed.document) : "";
  }

  test("a note is created with its contents, in a folder", async () => {
    await data.createFolder({ id: "f1", workspaceId, name: "Trips" });

    const { said, result } = await use("create_document", {
      title: "Lisbon",
      folderId: "f1",
      content: "# Lisbon\n\n- Book the ferry\n- Pack",
    });

    expect(said).toBe("Create the document “Lisbon” in “Trips” with 5 words");
    const documentId = (result as { id: string }).id;
    const [document] = await data.listDocuments(workspaceId);
    expect(document).toMatchObject({
      id: documentId,
      title: "Lisbon",
      folderId: "f1",
    });
    expect(await textOf(documentId)).toBe("Lisbon\nBook the ferry\nPack");
  });

  test("writing adds to the end, or replaces the whole document", async () => {
    await data.createDocument({ id: "d1", workspaceId });
    await data.renameDocument("d1", "Plan");
    await data.saveDocumentContent("d1", markdownToDocument("First idea"));

    expect(
      (
        await use("write_document", {
          id: "d1",
          mode: "append",
          content: "Second **idea**",
        })
      ).said,
    ).toBe("Add 2 words to the end of “Plan”");
    expect(await textOf("d1")).toBe("First idea\nSecond idea");
    expect((await run("read_document", { id: "d1" })) as object).toMatchObject({
      text: "First idea\n\nSecond **idea**",
    });

    expect(
      (
        await use("write_document", {
          id: "d1",
          mode: "replace",
          content: "Only this",
        })
      ).said,
    ).toBe("Rewrite “Plan”: it has 4 words now and will have 2 words");
    expect(await textOf("d1")).toBe("Only this");
  });

  test("writing into an empty document does not leave a blank line first", async () => {
    await data.createDocument({ id: "d1", workspaceId });

    await run("write_document", { id: "d1", mode: "append", content: "Hello" });

    expect(await data.getDocumentContent("d1")).toEqual(
      markdownToDocument("Hello"),
    );
  });

  test("a document too long to have been read whole cannot be replaced", async () => {
    await data.createDocument({ id: "d1", workspaceId });
    await data.saveDocumentContent(
      "d1",
      markdownToDocument("word ".repeat(3000)),
    );

    await expect(
      run("write_document", { id: "d1", mode: "replace", content: "Short" }),
    ).rejects.toThrow(
      "That document is too long to rewrite whole. Add to it instead.",
    );
  });

  test("a document can be renamed, filed and starred", async () => {
    await data.createFolder({ id: "f1", workspaceId, name: "Trips" });
    await data.createDocument({ id: "d1", workspaceId });

    const { said } = await use("update_document", {
      id: "d1",
      title: "Packing",
      folderId: "f1",
      favourite: true,
    });

    expect(said).toBe(
      "Change the document “Untitled”: rename it to “Packing”, move it to “Trips”, mark it as a favourite",
    );
    expect((await data.listDocuments(workspaceId))[0]).toMatchObject({
      title: "Packing",
      folderId: "f1",
      favorite: true,
    });
  });

  test("a document goes to the trash and comes back", async () => {
    await data.createDocument({ id: "d1", workspaceId });
    await data.renameDocument("d1", "Old notes");

    expect((await use("trash_document", { id: "d1" })).said).toBe(
      "Move “Old notes” to the trash. It can be restored for 30 days.",
    );
    expect(await data.listDocuments(workspaceId)).toEqual([]);
    expect(await run("list_documents", { trash: true })).toMatchObject({
      trash: [{ id: "d1", title: "Old notes" }],
    });
    await expect(run("read_document", { id: "d1" })).rejects.toThrow(
      "There is no document with that id.",
    );

    expect((await use("restore_document", { id: "d1" })).said).toBe(
      "Restore “Old notes” from the trash",
    );
    expect(await data.listTrash(workspaceId)).toEqual([]);
  });

  test("folders are added, renamed and deleted, keeping their documents", async () => {
    const { result } = await use("create_folder", { name: "Work" });
    const folderId = (result as { id: string }).id;
    await data.createDocument({ id: "d1", workspaceId, folderId });

    expect(await summary("rename_folder", { id: folderId, name: "Job" })).toBe(
      "Rename the folder “Work” to “Job”",
    );
    await run("rename_folder", { id: folderId, name: "Job" });

    expect(await summary("delete_folder", { id: folderId })).toBe(
      "Delete the folder “Job”; its 1 document will be kept outside any folder",
    );
    await run("delete_folder", { id: folderId });
    expect(await data.listFolders(workspaceId)).toEqual([]);
    expect((await data.listDocuments(workspaceId))[0]?.folderId).toBeNull();
  });
});

test("nothing is changed for an id that does not exist", async () => {
  for (const [name, message] of [
    ["delete_task", "There is no task with that id."],
    ["delete_exam", "There is no exam with that id."],
    ["delete_event", "There is no event with that id."],
    ["delete_project", "There is no project with that id."],
    ["delete_timetable", "There is no timetable with that id."],
    ["delete_timetable_class", "There is no timetable class with that id."],
    ["trash_document", "There is no document with that id."],
    ["restore_document", "There is no document with that id in the trash."],
    ["delete_folder", "There is no folder with that id."],
  ] as const) {
    await expect(summary(name, { id: "ghost" })).rejects.toThrow(message);
    await expect(run(name, { id: "ghost" })).rejects.toThrow(message);
  }
});

describe("undo", () => {
  /** Everything stored, without the times the database sets by itself. */
  async function snapshot() {
    const byId = <Item extends { id: string }>(items: Item[]) =>
      [...items].sort((a, b) => a.id.localeCompare(b.id));
    const strip = <Item extends object>(item: Item, ...keys: string[]) =>
      Object.fromEntries(
        Object.entries(item).filter(([key]) => !keys.includes(key)),
      );
    const timetables = await data.listTimetables(workspaceId);
    const documents = await data.listDocuments(workspaceId);
    return {
      tasks: byId(await data.listTasks(workspaceId)).map((task) =>
        strip(task, "createdAt", "completedAt"),
      ),
      projects: byId(await data.listProjects(workspaceId)),
      exams: byId(await data.listExams(workspaceId)).map((exam) =>
        strip(exam, "createdAt"),
      ),
      events: byId(await data.listEvents(workspaceId)).map((event) =>
        strip(event, "createdAt"),
      ),
      timetables: byId(timetables),
      entries: byId(
        (
          await Promise.all(
            timetables.map((timetable) =>
              data.listTimetableEntries(timetable.id),
            ),
          )
        ).flat(),
      ),
      folders: byId(await data.listFolders(workspaceId)),
      documents: await Promise.all(
        byId(documents).map(async (document) => ({
          ...strip(document, "updatedAt", "createdAt"),
          content: await data.getDocumentContent(document.id),
        })),
      ),
      trash: byId(await data.listTrash(workspaceId)).map((document) =>
        strip(document, "updatedAt", "createdAt", "deletedAt"),
      ),
      journal: await Promise.all(
        (await data.listJournal(workspaceId)).map(async (entry) => ({
          ...entry,
          updatedAt: undefined,
          entry: await data.getJournalEntry(workspaceId, entry.date),
        })),
      ),
      goals: byId(await data.listGoals(workspaceId)),
      habits: byId(await data.listHabits(workspaceId)),
      habitChecks: await data.listHabitChecks(
        workspaceId,
        "2000-01-01",
        "2100-01-01",
      ),
      links: (await data.listDocumentLinks(workspaceId))
        .map((link) => `${link.documentId} ${link.kind} ${link.targetId}`)
        .sort(),
    };
  }

  beforeEach(async () => {
    await data.createProject({
      id: "p1",
      workspaceId,
      name: "Thesis",
      color: "blue",
    });
    await data.createExam({
      id: "x1",
      workspaceId,
      subject: "Statistics",
      date: "2026-12-01",
      time: "09:00",
      location: "Hall A",
      notes: "Bring a calculator",
      reminder: 1440,
    });
    await addTask("t1", "Write chapter 2", {
      projectId: "p1",
      examId: "x1",
      dueDate: "2026-11-20",
      dueTime: "17:00",
      priority: "high",
      notes: "Long one",
    });
    await data.updateTask("t1", { status: "doing" });
    await addTask("t2", "Outline", { parentId: "t1" });
    await data.updateTask("t2", { status: "done" });
    await addTask("t3", "Revise", { examId: "x1" });
    await addTask("t4", "Bins", {
      dueDate: "2026-11-16",
      repeat: { frequency: "weekly", interval: 1, weekdays: [], until: null },
    });
    await addTask("t5", "Recycling", { parentId: "t4" });
    await data.createEvent({
      id: "e1",
      workspaceId,
      title: "Dentist",
      date: "2026-11-14",
      startMinute: 600,
      endMinute: 645,
      location: "Clinic",
      notes: "",
      color: "rose",
      reminder: 15,
    });
    await data.createEvent({
      id: "e2",
      workspaceId,
      title: "Seminar",
      date: "2026-11-09",
      startMinute: 840,
      endMinute: 900,
      location: "",
      notes: "",
      color: "green",
      repeat: {
        frequency: "weekly",
        interval: 1,
        weekdays: [1],
        until: null,
        skipped: ["2026-11-16"],
      },
    });
    await data.createTimetable({
      id: "tt",
      workspaceId,
      name: "Spring",
      days: [1, 2, 3, 4, 5],
      startHour: 8,
      endHour: 20,
    });
    await data.createTimetableEntry({
      id: "c1",
      timetableId: "tt",
      title: "Physics",
      day: 2,
      startMinute: 540,
      endMinute: 630,
      location: "Lab",
      color: "green",
    });
    await data.createHabit({
      id: "h1",
      workspaceId,
      name: "Read",
      days: [1, 3, 5],
      color: "green",
    });
    await data.setHabitCheck("h1", "2026-11-11", true);
    await data.saveJournalEntry({
      workspaceId,
      date: "2026-11-12",
      content: markdownToDocument("Quiet day."),
      mood: 3,
    });
    await data.createGoal({
      id: "g1",
      workspaceId,
      title: "Pass Statistics",
      notes: "Need it for next year",
      targetDate: "2026-12-01",
      measure: null,
    });
    await data.linkGoal("g1", { kind: "task", targetId: "t1" });
    await data.linkGoal("g1", { kind: "habit", targetId: "h1" });
    await data.setHabitCheck("h1", "2026-11-13", true);
    await data.createFolder({ id: "f1", workspaceId, name: "Trips" });
    await data.createFolder({ id: "f2", workspaceId, name: "Work" });
    await data.createDocument({ id: "d1", workspaceId, folderId: "f1" });
    await data.renameDocument("d1", "Lisbon");
    await data.saveDocumentContent(
      "d1",
      markdownToDocument("# Lisbon\n\n- Ferry"),
    );
    await data.createDocument({ id: "d2", workspaceId });
    await data.organizeDocument("d2", { autoTrash: true });
    await data.linkDocument({ documentId: "d2", kind: "task", targetId: "t1" });
    await data.trashDocument("d2");
    await data.linkDocument({ documentId: "d1", kind: "task", targetId: "t1" });
    await data.linkDocument({ documentId: "d1", kind: "task", targetId: "t2" });
    await data.linkDocument({
      documentId: "d1",
      kind: "event",
      targetId: "e1",
    });
    await data.organizeDocument("d1", { autoTrash: true });
    await data.linkDocument({ documentId: "d1", kind: "exam", targetId: "x1" });
  });

  const changes: Array<[name: string, input: object]> = [
    ["create_task", { title: "New", parentId: "t1", projectId: "p1" }],
    ["complete_task", { id: "t1" }],
    [
      "update_task",
      {
        id: "t1",
        title: "Other",
        notes: "",
        dueDate: null,
        priority: "low",
        status: "done",
        projectId: null,
        examId: null,
      },
    ],
    ["update_task", { id: "t3", parentId: "t1" }],
    ["delete_task", { id: "t1" }],
    ["complete_task", { id: "t4" }],
    ["update_task", { id: "t1", reminder: 60 }],
    ["update_event", { id: "e1", reminder: null }],
    ["update_event", { id: "e1", taskId: "t1" }],
    [
      "create_goal",
      {
        title: "Run 10 km",
        targetDate: "2027-03-01",
        measure: { current: 3, target: 10, unit: "km" },
      },
    ],
    [
      "update_goal",
      {
        id: "g1",
        title: "Pass Stats",
        targetDate: null,
        measure: { current: 2, target: 6, unit: "chapters" },
        achieved: true,
      },
    ],
    ["link_goal", { goalId: "g1", link: { kind: "project", targetId: "p1" } }],
    [
      "link_goal",
      { goalId: "g1", link: { kind: "task", targetId: "t1" }, linked: false },
    ],
    ["delete_goal", { id: "g1" }],
    ["write_journal", { content: "Gym, then *the essay*.", mood: 4 }],
    ["write_journal", { date: "2026-11-12", content: "Then a walk." }],
    [
      "write_journal",
      { date: "2026-11-12", mode: "replace", content: "Busy." },
    ],
    ["write_journal", { date: "2026-11-12", mood: null }],
    ["create_habit", { name: "Stretch", days: [6, 7] }],
    ["update_habit", { id: "h1", name: "Read more", days: [1, 2, 3, 4, 5] }],
    ["delete_habit", { id: "h1" }],
    ["check_habit", { id: "h1", date: "2026-11-12" }],
    ["check_habit", { id: "h1", done: false }],
    ["move_tasks", { taskIds: ["t1", "t4"], dueDate: "2026-11-21" }],
    [
      "plan_time_blocks",
      {
        blocks: [
          {
            date: "2026-11-15",
            startTime: "10:00",
            endTime: "11:00",
            taskId: "t1",
          },
          {
            date: "2026-11-15",
            startTime: "14:00",
            endTime: "15:30",
            examId: "x1",
          },
        ],
      },
    ],
    [
      "create_event",
      {
        title: "Revise",
        date: "2026-11-15",
        startTime: "10:00",
        endTime: "11:00",
        examId: "x1",
      },
    ],
    ["update_exam", { id: "x1", reminder: 2880 }],
    ["create_exam", { subject: "Physics", date: "2026-12-12", reminder: 1440 }],
    ["update_task", { id: "t4", status: "done", title: "Rubbish" }],
    ["update_task", { id: "t4", repeat: null }],
    [
      "update_task",
      { id: "t3", dueDate: "2026-11-30", repeat: { frequency: "monthly" } },
    ],
    [
      "create_task",
      {
        title: "Laundry",
        dueDate: "2026-11-14",
        repeat: { frequency: "weekly", weekdays: [6] },
      },
    ],
    ["create_project", { name: "Garden" }],
    ["update_project", { id: "p1", name: "Book", color: "rose" }],
    ["delete_project", { id: "p1" }],
    ["create_exam", { subject: "Law", date: "2026-12-10" }],
    ["update_exam", { id: "x1", date: "2026-12-02", time: null, notes: "" }],
    ["delete_exam", { id: "x1" }],
    ["create_event", { title: "Run", date: "2026-11-15" }],
    ["update_event", { id: "e1", allDay: true, title: "Doctor" }],
    ["delete_event", { id: "e1" }],
    [
      "create_event",
      {
        title: "Gym",
        date: "2026-11-16",
        repeat: { frequency: "weekly", weekdays: [1, 4] },
      },
    ],
    ["update_event", { id: "e2", title: "Seminar B", repeat: null }],
    [
      "update_event",
      {
        id: "e2",
        repeat: { frequency: "daily", interval: 2, until: "2026-12-31" },
      },
    ],
    ["delete_event", { id: "e2", onlyDate: "2026-11-23" }],
    ["delete_event", { id: "e2" }],
    ["create_timetable", { name: "Autumn" }],
    ["update_timetable", { id: "tt", days: [1, 3], endHour: 18 }],
    ["delete_timetable", { id: "tt" }],
    [
      "create_timetable_class",
      {
        timetableId: "tt",
        title: "Art",
        day: 5,
        startTime: "10:00",
        endTime: "11:00",
      },
    ],
    ["update_timetable_class", { id: "c1", day: 3, endTime: "12:00" }],
    ["delete_timetable_class", { id: "c1" }],
    ["create_document", { title: "New", folderId: "f2", content: "Hello" }],
    ["write_document", { id: "d1", mode: "append", content: "More" }],
    ["write_document", { id: "d1", mode: "replace", content: "All new" }],
    [
      "update_document",
      { id: "d1", title: "Porto", folderId: null, favourite: true },
    ],
    ["update_document", { id: "d1", folderId: "f2" }],
    ["update_document", { id: "d1", autoTrash: false }],
    ["trash_document", { id: "d1" }],
    ["restore_document", { id: "d2" }],
    ["link_document", { documentId: "d1", kind: "task", targetId: "t3" }],
    ["unlink_document", { documentId: "d1", kind: "exam", targetId: "x1" }],
    ["create_folder", { name: "Home" }],
    ["rename_folder", { id: "f1", name: "Travel" }],
    ["delete_folder", { id: "f1" }],
  ];

  test("covers every tool that changes something", () => {
    expect(new Set(changes.map(([name]) => name))).toEqual(
      new Set(
        ASSISTANT_TOOLS.filter((tool) => tool.summary).map((tool) => tool.name),
      ),
    );
  });

  test.each(changes)("%s %j can be put back exactly", async (name, input) => {
    const before = await snapshot();
    let undo: (() => Promise<void>) | undefined;
    const tool = toolNamed(name);

    await tool.run(tool.input.parse(input), {
      ...context,
      onUndo: (reverse) => {
        undo = reverse;
      },
    });
    expect(await snapshot()).not.toEqual(before);
    expect(undo).toBeDefined();

    await undo?.();
    expect(await snapshot()).toEqual(before);
  });
});

describe("links", () => {
  beforeEach(async () => {
    await data.createDocument({ id: "d1", workspaceId });
    await data.renameDocument("d1", "Reading");
    await data.createEvent({
      id: "e1",
      workspaceId,
      title: "Lecture",
      date: "2026-11-20",
      startMinute: null,
      endMinute: null,
      location: "",
      notes: "",
      color: "blue",
    });
  });

  test("a document is linked after naming both sides, and listed with its links", async () => {
    const { said } = await use("link_document", {
      documentId: "d1",
      kind: "event",
      targetId: "e1",
    });

    expect(said).toBe(
      `Link “Reading” to the event “Lecture (${day("2026-11-20")})”`,
    );
    expect(await run("list_documents", {})).toMatchObject({
      documents: [
        {
          id: "d1",
          linkedTo: [
            { kind: "event", id: "e1", name: `Lecture (${day("2026-11-20")})` },
          ],
        },
      ],
    });
  });

  test("linking to something that is not there, or unlinking what is not linked, fails", async () => {
    await expect(
      summary("link_document", {
        documentId: "d1",
        kind: "exam",
        targetId: "e1",
      }),
    ).rejects.toThrow("There is no exam with that id.");
    await expect(
      run("unlink_document", {
        documentId: "d1",
        kind: "event",
        targetId: "e1",
      }),
    ).rejects.toThrow("Those two are not linked.");
  });
});

describe("imported files", () => {
  beforeEach(async () => {
    await data.createFileDocument({
      id: "f1",
      workspaceId,
      title: "Syllabus",
      file: {
        storedName: "abc.pdf",
        originalName: "Syllabus 2026.pdf",
        size: 1000,
        kind: "pdf",
      },
      text: "Week one: introduction",
    });
  });

  test("are listed as files and read through the text found in them", async () => {
    expect(await run("list_documents", {})).toMatchObject({
      documents: [{ id: "f1", importedFile: "pdf: Syllabus 2026.pdf" }],
    });
    expect(await run("read_document", { id: "f1" })).toMatchObject({
      title: "Syllabus",
      importedFile: "Syllabus 2026.pdf",
      text: "Week one: introduction",
    });
  });

  test("cannot be written in", async () => {
    await expect(
      run("write_document", { id: "f1", mode: "append", content: "More" }),
    ).rejects.toThrow("That is an imported file, which cannot be written in.");
  });
});

describe("repeating events", () => {
  beforeEach(async () => {
    await data.createEvent({
      id: "s1",
      workspaceId,
      title: "Seminar",
      date: "2026-11-09",
      startMinute: 840,
      endMinute: 900,
      location: "",
      notes: "",
      color: "green",
      repeat: {
        frequency: "weekly",
        interval: 1,
        weekdays: [],
        until: null,
        skipped: [],
      },
    });
  });

  test("are added saying how they repeat", async () => {
    expect(
      await summary("create_event", {
        title: "Gym",
        date: "2026-11-16",
        startTime: "07:00",
        endTime: "08:00",
        repeat: { frequency: "weekly", weekdays: [1, 4] },
      }),
    ).toBe(
      `Add the event “Gym” on ${day("2026-11-16")}, 07:00 to 08:00, repeating every week on Mon and Thu`,
    );
  });

  test("show on each date of the schedule, marked as repeating", async () => {
    const days = (await run("get_schedule", {
      from: "2026-11-16",
      to: "2026-11-23",
    })) as Array<{
      date: string;
      timed: Array<{ id: string; repeats?: true }>;
    }>;

    expect(
      days.filter((each) => each.timed.length).map((each) => each.date),
    ).toEqual(["2026-11-16", "2026-11-23"]);
    expect(days[0]?.timed[0]).toMatchObject({ id: "s1", repeats: true });
  });

  test("lose one date without losing the series", async () => {
    expect(
      (await use("delete_event", { id: "s1", onlyDate: "2026-11-16" })).said,
    ).toBe(
      `Delete “Seminar” on ${day("2026-11-16")} only; the rest of the series stays`,
    );
    expect((await data.listEvents(workspaceId))[0]?.repeat?.skipped).toEqual([
      "2026-11-16",
    ]);
    await expect(
      run("delete_event", { id: "s1", onlyDate: "2026-11-17" }),
    ).rejects.toThrow("That event does not happen on that date.");
  });

  test("deleting the series says so", async () => {
    expect(await summary("delete_event", { id: "s1" })).toBe(
      "Delete the repeating event “Seminar” (every week on Mon), every occurrence",
    );
  });
});

test("finishing a repeating task adds the next, and undo takes it away", async () => {
  await addTask("bins", "Bins", {
    dueDate: "2030-01-07",
    repeat: { frequency: "weekly", interval: 1, weekdays: [], until: null },
  });
  let undo: (() => Promise<void>) | undefined;
  const tool = toolNamed("complete_task");

  await tool.run(tool.input.parse({ id: "bins" }), {
    ...context,
    onUndo: (reverse) => {
      undo = reverse;
    },
  });
  expect(
    (await data.listTasks(workspaceId)).map((task) => [
      task.dueDate,
      task.status,
    ]),
  ).toEqual([
    ["2030-01-07", "done"],
    ["2030-01-14", "todo"],
  ]);

  await undo?.();
  expect(await data.listTasks(workspaceId)).toMatchObject([
    { id: "bins", status: "todo", repeat: { frequency: "weekly" } },
  ]);
});

test("reminders are set and described when the assistant adds or changes things", async () => {
  expect(
    await summary("create_event", {
      title: "Dentist",
      date: "2026-11-20",
      startTime: "10:00",
      endTime: "10:30",
      reminder: 15,
    }),
  ).toBe(
    `Add the event “Dentist” on ${day("2026-11-20")}, 10:00 to 10:30, reminding you 15 minutes before`,
  );
  await run("create_task", {
    title: "Rent",
    dueDate: "2026-11-30",
    reminder: 0,
  });
  expect((await data.listTasks(workspaceId))[0]?.reminder).toBe(0);
  const [task] = await data.listTasks(workspaceId);
  expect(
    await summary("update_task", { id: task?.id ?? "", reminder: null }),
  ).toBe("Change “Rent”: remove its reminder");
});

test("a time block is described with what it is for", async () => {
  await addTask("essay", "Essay");
  expect(
    await summary("create_event", {
      title: "Essay",
      date: "2026-11-20",
      startTime: "14:00",
      endTime: "15:00",
      taskId: "essay",
    }),
  ).toBe(
    `Add the event “Essay” on ${day("2026-11-20")}, 14:00 to 15:00, for the task “Essay”`,
  );
  await run("create_event", {
    title: "Essay",
    date: "2026-11-20",
    startTime: "14:00",
    endTime: "15:00",
    taskId: "essay",
  });
  const days = (await run("get_schedule", {
    from: "2026-11-20",
    to: "2026-11-20",
  })) as Array<{ timed: Array<{ forTaskId?: string }> }>;
  expect(days[0]?.timed[0]?.forTaskId).toBe("essay");
});

describe("planning", () => {
  beforeEach(async () => {
    await data.createProject({
      id: "p",
      workspaceId,
      name: "Uni",
      color: "green",
    });
    await addTask("essay", "Essay", { projectId: "p", dueDate: "2026-11-16" });
    await data.createExam({
      id: "stats",
      workspaceId,
      subject: "Statistics",
      date: "2026-11-18",
      time: null,
      location: "",
      notes: "",
    });
    await data.createEvent({
      id: "lecture",
      workspaceId,
      title: "Lecture",
      date: "2026-11-14",
      startMinute: 600,
      endMinute: 720,
      location: "",
      notes: "",
      color: "blue",
    });
  });

  test("finds the free time around what is there, from now on today", async () => {
    const days = (await tool("find_free_time").run(
      tool("find_free_time").input.parse({
        from: "2026-11-13",
        to: "2026-11-14",
        minMinutes: 60,
      }),
      { ...context, now: new Date(2026, 10, 13, 20, 10) },
    )) as Array<{ date: string; free: Array<{ from: string; to: string }> }>;

    expect(days).toEqual([
      expect.objectContaining({
        date: "2026-11-13",
        free: [{ from: "20:15", to: "22:00", minutes: 105 }],
      }),
      expect.objectContaining({
        date: "2026-11-14",
        free: [
          { from: "08:00", to: "10:00", minutes: 120 },
          { from: "12:00", to: "22:00", minutes: 600 },
        ],
      }),
    ]);
  });

  test("a plan is shown whole, named after its tasks and exams, and placed at once", async () => {
    const plan = {
      blocks: [
        {
          date: "2026-11-14",
          startTime: "14:00",
          endTime: "15:30",
          examId: "stats",
        },
        {
          date: "2026-11-14",
          startTime: "08:30",
          endTime: "09:30",
          taskId: "essay",
        },
        {
          date: "2026-11-15",
          startTime: "10:00",
          endTime: "10:45",
          title: "Gym",
          reminder: 15,
        },
      ],
    };

    expect(await summary("plan_time_blocks", plan)).toBe(
      [
        "Plan 3 time blocks:",
        `• ${day("2026-11-14")}, 08:30–09:30: Essay`,
        `• ${day("2026-11-14")}, 14:00–15:30: Study: Statistics`,
        `• ${day("2026-11-15")}, 10:00–10:45: Gym`,
      ].join("\n"),
    );
    expect(await run("plan_time_blocks", plan)).toEqual({ planned: 3 });
    const events = await data.listEvents(workspaceId);
    expect(events.filter((event) => event.id !== "lecture")).toMatchObject([
      { title: "Essay", taskId: "essay", color: "green", startMinute: 510 },
      { title: "Study: Statistics", examId: "stats", color: "violet" },
      { title: "Gym", reminder: 15, color: "blue" },
    ]);
  });

  test("a plan that clashes, or starts in the past, is refused before it is shown", async () => {
    await expect(
      summary("plan_time_blocks", {
        blocks: [
          {
            date: "2026-11-14",
            startTime: "11:00",
            endTime: "12:30",
            title: "Read",
          },
        ],
      }),
    ).rejects.toThrow("overlaps “Lecture” (10:00–12:00)");
    await expect(
      summary("plan_time_blocks", {
        blocks: [
          {
            date: "2026-11-15",
            startTime: "09:00",
            endTime: "10:00",
            title: "A",
          },
          {
            date: "2026-11-15",
            startTime: "09:30",
            endTime: "10:30",
            title: "B",
          },
        ],
      }),
    ).rejects.toThrow("overlaps another block in the plan");
    await expect(
      summary("plan_time_blocks", {
        blocks: [
          {
            date: "2026-11-12",
            startTime: "09:00",
            endTime: "10:00",
            title: "A",
          },
        ],
      }),
    ).rejects.toThrow("would start in the past");
  });
});

function tool(name: string) {
  return toolNamed(name);
}

describe("briefings", () => {
  test("a day's review holds what got done, what was left and its blocks", async () => {
    // Finishing stamps the real clock, so the review is of the real today.
    const now = toLocalDate(new Date());
    const yesterday = addDays(now, -1);
    await addTask("done", "Read chapter 3", { dueDate: now });
    await addTask("late", "Essay", { dueDate: yesterday, priority: "high" });
    await addTask("today", "Email tutor", { dueDate: now });
    await addTask("later", "Revise", { dueDate: addDays(now, 3) });
    await data.updateTask("done", { status: "done" });
    await data.createEvent({
      id: "block",
      workspaceId,
      title: "Read chapter 3",
      date: now,
      startMinute: 540,
      endMinute: 600,
      location: "",
      notes: "",
      color: "blue",
      taskId: "done",
    });

    const tool = toolNamed("review_day");
    expect(
      await tool.run(tool.input.parse({}), { ...context, today: now }),
    ).toEqual({
      date: now,
      day: formatLocalDate(now, now),
      finished: [{ id: "done", title: "Read chapter 3" }],
      stillOpen: [
        {
          id: "late",
          title: "Essay",
          due: yesterday,
          overdue: true,
          priority: "high",
        },
        {
          id: "today",
          title: "Email tutor",
          due: now,
          overdue: false,
          priority: undefined,
        },
      ],
      blocks: [
        {
          title: "Read chapter 3",
          time: "09:00–10:00",
          forTask: "Read chapter 3",
          taskDone: true,
          forExam: undefined,
        },
      ],
    });
  });

  test("what was left moves to another day as one change", async () => {
    await addTask("a", "Essay", { dueDate: "2026-11-12", dueTime: "17:00" });
    await addTask("b", "Email tutor", { dueDate: "2026-11-13" });

    expect(
      await summary("move_tasks", {
        taskIds: ["a", "b"],
        dueDate: "2026-11-14",
      }),
    ).toBe(
      `Move 2 tasks to ${formatLocalDate("2026-11-14", today)}: “Essay”, “Email tutor”`,
    );
    await run("move_tasks", { taskIds: ["a", "b"], dueDate: "2026-11-14" });
    expect(await data.listTasks(workspaceId)).toMatchObject([
      { id: "a", dueDate: "2026-11-14", dueTime: "17:00" },
      { id: "b", dueDate: "2026-11-14" },
    ]);
  });
});

test("the assistant sees outside calendars, and plans around them", async () => {
  await data.createCalendarFeed({
    id: "g",
    workspaceId,
    name: "Google",
    url: "https://example.com/g.ics",
    color: "rose",
  });
  await data.recordCalendarSync("g", {
    syncedAt: "2026-11-13T10:00:00.000Z",
    events: [
      {
        id: "a",
        title: "Dentist",
        date: "2026-11-15",
        startMinute: 600,
        endMinute: 660,
        location: "Clinic",
      },
    ],
  });

  const days = (await run("get_schedule", {
    from: "2026-11-15",
    to: "2026-11-15",
  })) as Array<{ timed: unknown[] }>;
  expect(days[0]?.timed).toEqual([
    expect.objectContaining({
      kind: "from the calendar Google (read-only)",
      title: "Dentist",
      start: "10:00",
      end: "11:00",
    }),
  ]);
  await expect(
    summary("plan_time_blocks", {
      blocks: [
        {
          date: "2026-11-15",
          startTime: "10:30",
          endTime: "11:30",
          title: "Read",
        },
      ],
    }),
  ).rejects.toThrow("overlaps “Dentist”");
});

describe("habits", () => {
  beforeEach(async () => {
    await data.createHabit({
      id: "read",
      workspaceId,
      name: "Read",
      days: [1, 2, 3, 4, 5, 6, 7],
      color: "green",
      createdAt: "2026-11-01T08:00:00.000Z",
    });
    await data.setHabitCheck("read", "2026-11-11", true);
    await data.setHabitCheck("read", "2026-11-12", true);
  });

  test("are listed with today, the streak and the last 30 days", async () => {
    expect(await run("list_habits", {})).toEqual([
      {
        id: "read",
        name: "Read",
        days: "Every day",
        dueToday: true,
        doneToday: false,
        streak: 2,
        last30Days: "2 of 12",
      },
    ]);
  });

  test("are added, and ticked off, with the change said first", async () => {
    expect(
      await summary("create_habit", { name: "Stretch", days: [6, 7] }),
    ).toBe("Add the habit “Stretch”, weekends");
    expect(await summary("check_habit", { id: "read" })).toBe(
      "Mark “Read” done today",
    );
    expect(
      await summary("check_habit", { id: "read", date: "2026-11-10" }),
    ).toBe(`Mark “Read” done on ${day("2026-11-10")}`);
    await run("check_habit", { id: "read" });
    expect(
      (await data.listHabitChecks(workspaceId, today, today)).map(
        (check) => check.date,
      ),
    ).toEqual([today]);
    await expect(
      run("check_habit", { id: "read", date: "2026-11-14" }),
    ).rejects.toThrow("today or earlier");
  });
});

describe("journal", () => {
  beforeEach(async () => {
    await data.saveJournalEntry({
      workspaceId,
      date: "2026-11-11",
      content: markdownToDocument("Exam went **well**."),
      mood: 5,
    });
    await data.saveJournalEntry({
      workspaceId,
      date: "2026-11-12",
      content: markdownToDocument("Tired."),
    });
  });

  test("is read day by day, oldest first, with the mood", async () => {
    expect(
      await run("read_journal", { from: "2026-11-01", to: "2026-11-13" }),
    ).toEqual([
      expect.objectContaining({
        date: "2026-11-11",
        mood: "Great",
        text: "Exam went **well**.",
      }),
      expect.objectContaining({
        date: "2026-11-12",
        mood: undefined,
        text: "Tired.",
      }),
    ]);
    expect(
      await run("read_journal", { from: "2026-10-01", to: "2026-10-05" }),
    ).toBe("Nothing was written on those days.");
    await expect(
      run("read_journal", { from: "2026-09-01", to: "2026-11-13" }),
    ).rejects.toThrow("at most 31 days");
  });

  test("is written only as said first, and never for a day to come", async () => {
    expect(
      await summary("write_journal", { content: "A good run.", mood: 4 }),
    ).toBe("In the journal for today: add 3 words and set the mood to good");
    expect(
      await summary("write_journal", {
        date: "2026-11-12",
        mode: "replace",
        content: "Fine.",
      }),
    ).toBe(`In the journal for ${day("2026-11-12")}: rewrite it with 1 word`);

    await run("write_journal", { date: "2026-11-12", content: "Slept early." });
    expect(
      documentToPlainText(
        (await data.getJournalEntry(workspaceId, "2026-11-12"))?.content ??
          markdownToDocument(""),
      ),
    ).toBe("Tired.\nSlept early.");
    await expect(
      run("write_journal", { date: "2026-11-14", content: "Later" }),
    ).rejects.toThrow("today and the days before");
  });
});

describe("goals", () => {
  beforeEach(async () => {
    await data.createProject({
      id: "p",
      workspaceId,
      name: "Stats",
      color: "green",
    });
    await addTask("mock", "Mock exam", { projectId: "p" });
    await addTask("notes", "Read notes", { projectId: "p" });
    await data.updateTask("notes", { status: "done" });
    await data.createGoal({
      id: "pass",
      workspaceId,
      title: "Pass Statistics",
      notes: "",
      targetDate: "2026-12-01",
      measure: null,
    });
    await data.linkGoal("pass", { kind: "project", targetId: "p" });
  });

  test("are listed with what leads to them and the progress made", async () => {
    expect(await run("list_goals", {})).toEqual([
      expect.objectContaining({
        id: "pass",
        title: "Pass Statistics",
        daysLeft: 18,
        progress: 50,
        tasks: "1 of 2 done",
        links: [{ kind: "project", targetId: "p", name: "Stats" }],
      }),
    ]);
  });

  test("are added, measured and linked as said first", async () => {
    expect(
      await summary("create_goal", {
        title: "Run 10 km",
        targetDate: "2027-03-01",
        measure: { current: 3, target: 10, unit: "km" },
      }),
    ).toBe(
      `Add the goal “Run 10 km”, by ${day("2027-03-01")}, measured as 3 of 10 km`,
    );
    expect(
      await summary("update_goal", {
        id: "pass",
        measure: { current: 2, target: 6, unit: "chapters" },
        achieved: true,
      }),
    ).toBe(
      "Change the goal “Pass Statistics”: set it to 2 of 6 chapters, mark it achieved",
    );
    expect(
      await summary("link_goal", {
        goalId: "pass",
        link: { kind: "task", targetId: "mock" },
      }),
    ).toBe("Link the task “Mock exam” to the goal “Pass Statistics”");
    await expect(
      summary("link_goal", {
        goalId: "pass",
        link: { kind: "habit", targetId: "nope" },
      }),
    ).rejects.toThrow("no habit");
  });
});

test("a week is reviewed next to the week before", async () => {
  await data.createProject({
    id: "p",
    workspaceId,
    name: "LBAW",
    color: "green",
  });
  await addTask("t", "Report", { projectId: "p" });
  for (const [id, date] of [
    ["this", "2026-11-10"],
    ["before", "2026-11-03"],
    ["before2", "2026-11-04"],
  ] as const) {
    await data.createEvent({
      id,
      workspaceId,
      title: "Report",
      date,
      startMinute: 600,
      endMinute: 690,
      location: "",
      notes: "",
      color: "green",
      taskId: "t",
    });
  }
  expect(await run("review_week", {})).toMatchObject({
    week: `${day("2026-11-09")} to ${day("2026-11-15")}`,
    timeInBlocks: "1 h 30 min",
    timeInBlocksWeekBefore: "3 h",
    byProjectOrSubject: [
      { name: "LBAW", time: "1 h 30 min", weekBefore: "3 h" },
    ],
  });
});
