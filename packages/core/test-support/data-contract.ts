import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, test } from "vitest";
import {
  type AtlasData,
  type AtlasDocument,
  createEmptyDocument,
  markdownToDocument,
  parseDocument,
  toLocalDate,
} from "../src";

/**
 * What every data layer must do, whichever database is behind it. Run it
 * against each implementation so screens can rely on identical behaviour.
 */
export function describeAtlasData(
  name: string,
  setup: () => Promise<AtlasData>,
): void {
  describe(name, () => {
    let data: AtlasData;
    let workspaceId: string;

    beforeAll(async () => {
      data = await setup();
      workspaceId = (await data.listWorkspaces())[0]?.id ?? "";
    });

    test("starts with one workspace, called Personal", async () => {
      const workspaces = await data.listWorkspaces();

      expect(workspaces).toHaveLength(1);
      expect(workspaces[0]?.name).toBe("Personal");
    });

    describe("documents", () => {
      const firstId = randomUUID();
      const secondId = randomUUID();

      test("are created with the given id and listed newest first", async () => {
        const first = await data.createDocument({ id: firstId, workspaceId });
        await data.createDocument({ id: secondId, workspaceId });
        const documents = await data.listDocuments(workspaceId);

        expect(first).toMatchObject({ id: firstId, title: "" });
        expect(documents.map((document) => document.id)).toEqual([
          secondId,
          firstId,
        ]);
      });

      test("can be renamed", async () => {
        const renamed = await data.renameDocument(secondId, "Trip plan");
        const documents = await data.listDocuments(workspaceId);

        expect(renamed).toMatchObject({ id: secondId, title: "Trip plan" });
        expect(documents[0]?.title).toBe("Trip plan");
      });

      test("refuse a title longer than the limit, with a readable message", async () => {
        await expect(
          data.renameDocument(secondId, "x".repeat(301)),
        ).rejects.toThrow("Could not rename the document.");
      });

      test("refuse to rename a document that does not exist", async () => {
        await expect(
          data.renameDocument(randomUUID(), "Ghost"),
        ).rejects.toThrow("Could not rename the document.");
      });

      test("start with the empty document as their content", async () => {
        const content = await data.getDocumentContent(firstId);

        expect(parseDocument(content)).toEqual({
          ok: true,
          document: createEmptyDocument(),
        });
      });

      test("give back exactly the content that was saved", async () => {
        const content: AtlasDocument = {
          version: 1,
          type: "doc",
          content: [
            {
              type: "heading",
              attrs: { level: 1 },
              content: [{ type: "text", text: "Trip plan" }],
            },
            {
              type: "paragraph",
              content: [
                { type: "text", text: "Book the " },
                { type: "text", text: "ferry", marks: [{ type: "bold" }] },
              ],
            },
          ],
        };

        const saved = await data.saveDocumentContent(firstId, content);

        expect(saved.id).toBe(firstId);
        expect(await data.getDocumentContent(firstId)).toEqual(content);
      });

      test("give their words, without formatting, for search", async () => {
        const texts = await data.listDocumentTexts(workspaceId);

        expect(texts.find((item) => item.id === firstId)?.text).toBe(
          "Trip plan\nBook the ferry",
        );
        expect(texts.find((item) => item.id === secondId)?.text).toBe("");
      });

      test("refuse to open or save a document that does not exist", async () => {
        await expect(data.getDocumentContent(randomUUID())).rejects.toThrow(
          "Could not open the document.",
        );
        await expect(
          data.saveDocumentContent(randomUUID(), createEmptyDocument()),
        ).rejects.toThrow("Could not save the document.");
      });

      test("start as plain text documents, unfiled and not favourites", async () => {
        const [document] = await data.listDocuments(workspaceId);

        expect(document).toMatchObject({
          type: "text",
          favorite: false,
          folderId: null,
        });
      });

      test("can be marked as a favourite without counting as edited", async () => {
        const before = (await data.listDocuments(workspaceId)).find(
          (document) => document.id === firstId,
        );

        const saved = await data.organizeDocument(firstId, { favorite: true });

        expect(saved).toMatchObject({
          favorite: true,
          updatedAt: before?.updatedAt,
        });
        expect(
          (await data.organizeDocument(firstId, { favorite: false })).favorite,
        ).toBe(false);
      });

      test("can be set to go to the trash after their events, without counting as edited", async () => {
        const before = (await data.listDocuments(workspaceId)).find(
          (document) => document.id === firstId,
        );

        const saved = await data.organizeDocument(firstId, { autoTrash: true });

        expect(saved).toMatchObject({
          autoTrash: true,
          updatedAt: before?.updatedAt,
        });
        expect(
          (await data.organizeDocument(firstId, { autoTrash: false }))
            .autoTrash,
        ).toBeUndefined();
      });

      test("can be filed in a folder, created in one, and taken out again", async () => {
        const folderId = randomUUID();
        const folder = await data.createFolder({
          id: folderId,
          workspaceId,
          name: "Travel",
        });
        expect(folder).toEqual({ id: folderId, name: "Travel" });
        expect(await data.listFolders(workspaceId)).toEqual([folder]);

        expect(
          (await data.organizeDocument(firstId, { folderId })).folderId,
        ).toBe(folderId);
        const createdId = randomUUID();
        expect(
          (await data.createDocument({ id: createdId, workspaceId, folderId }))
            .folderId,
        ).toBe(folderId);
        expect(
          (await data.organizeDocument(firstId, { folderId: null })).folderId,
        ).toBeNull();

        expect(await data.renameFolder(folderId, "Trips")).toEqual({
          id: folderId,
          name: "Trips",
        });

        await data.deleteFolder(folderId);
        expect(await data.listFolders(workspaceId)).toEqual([]);
        // The document that was in the folder is kept, outside any folder.
        expect(
          (await data.listDocuments(workspaceId)).find(
            (document) => document.id === createdId,
          ),
        ).toMatchObject({ folderId: null });
        await data.trashDocument(createdId);
        await data.deleteDocumentForever(createdId);
      });

      test("refuse a folder that is not there, and a folder without a name", async () => {
        await expect(
          data.organizeDocument(firstId, { folderId: randomUUID() }),
        ).rejects.toThrow("Could not update the document.");
        await expect(
          data.createDocument({
            id: randomUUID(),
            workspaceId,
            folderId: randomUUID(),
          }),
        ).rejects.toThrow("Could not create the document.");
        await expect(
          data.createFolder({ id: randomUUID(), workspaceId, name: "  " }),
        ).rejects.toThrow("Could not create the folder.");
        await expect(data.renameFolder(randomUUID(), "Ghost")).rejects.toThrow(
          "Could not rename the folder.",
        );
      });

      test("move to the trash, which takes them out of lists and search", async () => {
        await data.organizeDocument(secondId, {
          favorite: true,
          autoTrash: true,
        });
        await data.trashDocument(secondId);

        expect(
          (await data.listDocuments(workspaceId)).map(
            (document) => document.id,
          ),
        ).toEqual([firstId]);
        expect(
          (await data.listDocumentTexts(workspaceId)).map((text) => text.id),
        ).toEqual([firstId]);
        const trash = await data.listTrash(workspaceId);
        expect(trash).toHaveLength(1);
        expect(trash[0]).toMatchObject({
          id: secondId,
          title: "Trip plan",
          favorite: true,
        });
        expect(Number.isNaN(Date.parse(trash[0]?.deletedAt ?? ""))).toBe(false);
      });

      test("keep the time they were first trashed if trashed again", async () => {
        const [before] = await data.listTrash(workspaceId);
        await data.trashDocument(secondId);

        expect((await data.listTrash(workspaceId))[0]?.deletedAt).toBe(
          before?.deletedAt,
        );
      });

      test("come back from the trash as they were, with auto-delete off", async () => {
        const [trashed] = await data.listTrash(workspaceId);
        expect(trashed?.id).toBe(secondId);
        const restored = await data.restoreDocument(secondId);
        expect(restored.autoTrash).toBeUndefined();

        expect(restored).toMatchObject({
          id: secondId,
          title: "Trip plan",
          favorite: true,
        });
        expect(await data.listTrash(workspaceId)).toEqual([]);
        expect(
          (await data.listDocuments(workspaceId)).map(
            (document) => document.id,
          ),
        ).toContain(secondId);
      });

      test("are deleted for good only from the trash", async () => {
        await expect(data.deleteDocumentForever(secondId)).rejects.toThrow(
          "Could not delete the document.",
        );

        await data.trashDocument(secondId);
        await data.deleteDocumentForever(secondId);

        expect(await data.listTrash(workspaceId)).toEqual([]);
        expect(
          (await data.listDocuments(workspaceId)).map(
            (document) => document.id,
          ),
        ).toEqual([firstId]);
        await expect(data.getDocumentContent(secondId)).rejects.toThrow(
          "Could not open the document.",
        );
      });

      test("leave the trash for good when it is emptied, or once they are old enough", async () => {
        const oldId = randomUUID();
        const newId = randomUUID();
        await data.createDocument({ id: oldId, workspaceId });
        await data.createDocument({ id: newId, workspaceId });
        await data.trashDocument(oldId);
        await data.trashDocument(newId);

        await data.emptyTrash(workspaceId, {
          deletedBefore: "2000-01-01T00:00:00.000Z",
        });
        expect(await data.listTrash(workspaceId)).toHaveLength(2);

        await data.emptyTrash(workspaceId, {
          deletedBefore: "2999-01-01T00:00:00.000Z",
        });
        expect(await data.listTrash(workspaceId)).toEqual([]);

        await data.createDocument({ id: oldId, workspaceId });
        await data.trashDocument(oldId);
        await data.emptyTrash(workspaceId);
        expect(await data.listTrash(workspaceId)).toEqual([]);
        expect(
          (await data.listDocuments(workspaceId)).map(
            (document) => document.id,
          ),
        ).toEqual([firstId]);
      });

      test("refuse to trash or restore a document that does not exist", async () => {
        await expect(data.trashDocument(randomUUID())).rejects.toThrow(
          "Could not move the document to the trash.",
        );
        await expect(data.restoreDocument(randomUUID())).rejects.toThrow(
          "Could not restore the document.",
        );
      });
    });

    describe("tasks and projects", () => {
      const taskId = randomUUID();
      const subtaskId = randomUUID();
      const projectId = randomUUID();
      const draft = {
        title: "Essay",
        notes: "",
        priority: "none" as const,
        dueDate: null,
        dueTime: null,
        projectId: null,
        examId: null,
        parentId: null,
      };

      test("a project is created and listed", async () => {
        const created = await data.createProject({
          id: projectId,
          workspaceId,
          name: "History",
          color: "amber",
        });

        expect(created).toEqual({
          id: projectId,
          name: "History",
          color: "amber",
        });
        expect(await data.listProjects(workspaceId)).toEqual([created]);
      });

      test("a task starts as to-do, with whatever was filled in", async () => {
        const created = await data.createTask({
          id: taskId,
          workspaceId,
          ...draft,
          notes: "Two thousand words",
          priority: "high",
          dueDate: "2026-12-01",
          dueTime: "23:59",
          projectId,
        });

        expect(created).toMatchObject({
          id: taskId,
          title: "Essay",
          notes: "Two thousand words",
          status: "todo",
          priority: "high",
          dueDate: "2026-12-01",
          dueTime: "23:59",
          projectId,
          parentId: null,
          completedAt: null,
        });
      });

      test("a task needs neither a date nor a project", async () => {
        const created = await data.createTask({
          id: randomUUID(),
          workspaceId,
          ...draft,
          title: "Someday",
        });

        expect(created).toMatchObject({ dueDate: null, projectId: null });
      });

      test("a subtask belongs to its task, and cannot have subtasks itself", async () => {
        const subtask = await data.createTask({
          id: subtaskId,
          workspaceId,
          ...draft,
          title: "Outline",
          parentId: taskId,
        });

        expect(subtask.parentId).toBe(taskId);
        await expect(
          data.createTask({
            id: randomUUID(),
            workspaceId,
            ...draft,
            title: "Too deep",
            parentId: subtaskId,
          }),
        ).rejects.toThrow("Could not add the task.");
      });

      test("a task can become a subtask and a task of its own again, but never nests", async () => {
        const otherId = randomUUID();
        await data.createTask({
          id: otherId,
          workspaceId,
          ...draft,
          title: "Other",
        });

        expect(
          (await data.updateTask(otherId, { parentId: taskId })).parentId,
        ).toBe(taskId);
        expect(
          (await data.updateTask(otherId, { parentId: null })).parentId,
        ).toBeNull();
        await expect(
          data.updateTask(otherId, { parentId: subtaskId }),
        ).rejects.toThrow("Could not save the task.");
        await expect(
          data.updateTask(taskId, { parentId: otherId }),
        ).rejects.toThrow("Could not save the task.");
        await expect(
          data.updateTask(otherId, { parentId: otherId }),
        ).rejects.toThrow("Could not save the task.");
        await data.deleteTask(otherId);
      });

      test("marking a task done records when, and reopening clears it", async () => {
        const done = await data.updateTask(taskId, { status: "done" });
        const reopened = await data.updateTask(taskId, { status: "doing" });

        expect(done.status).toBe("done");
        expect(done.completedAt).toEqual(expect.any(String));
        expect(reopened).toMatchObject({ status: "doing", completedAt: null });
        // Nothing else moved.
        expect(reopened).toMatchObject({ title: "Essay", priority: "high" });
      });

      test("a task can be edited, and its date and project cleared", async () => {
        const saved = await data.updateTask(taskId, {
          title: "Essay draft",
          priority: "low",
          dueDate: null,
          dueTime: null,
          projectId: null,
        });

        expect(saved).toMatchObject({
          title: "Essay draft",
          priority: "low",
          dueDate: null,
          dueTime: null,
          projectId: null,
        });
      });

      test("refuses a blank title, a time without a date, or an unknown project", async () => {
        await expect(data.updateTask(taskId, { title: "  " })).rejects.toThrow(
          "Could not save the task.",
        );
        await expect(
          data.updateTask(taskId, { dueTime: "09:00" }),
        ).rejects.toThrow("Could not save the task.");
        await expect(
          data.updateTask(taskId, { projectId: randomUUID() }),
        ).rejects.toThrow("Could not save the task.");
      });

      test("deleting a project keeps its tasks, without a project", async () => {
        await data.updateTask(taskId, { projectId });

        await data.deleteProject(projectId);

        const tasks = await data.listTasks(workspaceId);
        expect(await data.listProjects(workspaceId)).toEqual([]);
        expect(tasks.find((task) => task.id === taskId)?.projectId).toBeNull();
      });

      test("deleting a task deletes its subtasks", async () => {
        await data.deleteTask(taskId);

        const titles = (await data.listTasks(workspaceId)).map(
          (task) => task.title,
        );
        expect(titles).toEqual(["Someday"]);
      });
    });

    describe("time blocks", () => {
      test("an event can be time for a task or an exam, and stays when they go", async () => {
        const taskId = randomUUID();
        const examId = randomUUID();
        await data.createTask({
          id: taskId,
          workspaceId,
          title: "Revise",
          notes: "",
          priority: "none",
          dueDate: null,
          dueTime: null,
          projectId: null,
          examId: null,
          parentId: null,
        });
        await data.createExam({
          id: examId,
          workspaceId,
          subject: "Algebra",
          date: "2030-06-01",
          time: null,
          location: "",
          notes: "",
        });
        const blockId = randomUUID();
        const block = await data.createEvent({
          id: blockId,
          workspaceId,
          title: "Revise",
          date: "2030-05-30",
          startMinute: 600,
          endMinute: 660,
          location: "",
          notes: "",
          color: "blue",
          taskId,
        });
        expect(block).toMatchObject({ taskId });
        const { taskId: _kept, ...rest } = block;
        expect(
          (await data.updateEvent(blockId, { ...rest, examId })).taskId,
        ).toBe(taskId);
        await expect(
          data.updateEvent(blockId, { ...rest, taskId: randomUUID() }),
        ).rejects.toThrow("Could not save the event.");

        await data.deleteTask(taskId);
        await data.deleteExam(examId);
        const [left] = (await data.listEvents(workspaceId)).filter(
          (event) => event.id === blockId,
        );
        expect(left).toMatchObject({ id: blockId, title: "Revise" });
        expect(left?.taskId).toBeUndefined();
        expect(left?.examId).toBeUndefined();
        await data.deleteEvent(blockId);
      });
    });

    describe("goals", () => {
      test("are added with a measure, changed, linked and deleted with their links", async () => {
        const id = randomUUID();
        const added = await data.createGoal({
          id,
          workspaceId,
          title: "Run 10 km",
          notes: "",
          targetDate: "2031-06-01",
          measure: { current: 3, target: 10, unit: "km" },
        });
        expect(added).toMatchObject({
          id,
          title: "Run 10 km",
          targetDate: "2031-06-01",
          measure: { current: 3, target: 10, unit: "km" },
          links: [],
          achievedAt: null,
        });

        expect(
          await data.updateGoal(id, {
            measure: { current: 4.5, target: 10, unit: "km" },
          }),
        ).toMatchObject({ title: "Run 10 km", measure: { current: 4.5 } });
        expect(
          await data.updateGoal(id, { measure: null, targetDate: null }),
        ).toMatchObject({ measure: null, targetDate: null });

        await data.linkGoal(id, { kind: "task", targetId: "t" });
        await data.linkGoal(id, { kind: "task", targetId: "t" });
        await data.linkGoal(id, { kind: "habit", targetId: "h" });
        await data.unlinkGoal(id, { kind: "habit", targetId: "h" });
        expect(
          (
            await data.updateGoal(id, {
              achievedAt: "2031-05-30T10:00:00.000Z",
            })
          ).links,
        ).toEqual([{ kind: "task", targetId: "t" }]);
        expect(
          (await data.listGoals(workspaceId)).find((goal) => goal.id === id)
            ?.achievedAt,
        ).toBe("2031-05-30T10:00:00.000Z");

        await data.deleteGoal(id);
        expect(
          (await data.listGoals(workspaceId)).map((goal) => goal.id),
        ).not.toContain(id);
        await expect(
          data.linkGoal(id, { kind: "task", targetId: "t" }),
        ).rejects.toThrow();
      });
    });

    describe("journal", () => {
      test("keeps one entry a day, its words and mood changed apart", async () => {
        const date = "2031-05-04";
        expect(await data.getJournalEntry(workspaceId, date)).toBeNull();

        const content = markdownToDocument(
          "A long day.\n\nThe exam went well.",
        );
        const saved = await data.saveJournalEntry({
          workspaceId,
          date,
          content,
        });
        expect(saved).toMatchObject({
          date,
          mood: null,
          text: "A long day.\nThe exam went well.",
        });
        await data.saveJournalEntry({ workspaceId, date, mood: 4 });
        expect(await data.getJournalEntry(workspaceId, date)).toEqual({
          date,
          mood: 4,
          content,
        });

        await data.saveJournalEntry({
          workspaceId,
          date: "2031-05-05",
          mood: 2,
        });
        await data.saveJournalEntry({
          workspaceId,
          date: "2031-05-06",
          content: markdownToDocument(""),
        });
        const listed = (await data.listJournal(workspaceId)).filter((entry) =>
          entry.date.startsWith("2031-05"),
        );
        expect(listed.map((entry) => [entry.date, entry.mood])).toEqual([
          ["2031-05-05", 2],
          ["2031-05-04", 4],
        ]);

        await data.saveJournalEntry({ workspaceId, date, mood: null });
        expect(
          (await data.getJournalEntry(workspaceId, date))?.mood,
        ).toBeNull();
        for (const each of ["2031-05-04", "2031-05-05", "2031-05-06"]) {
          await data.deleteJournalEntry(workspaceId, each);
        }
        expect(await data.getJournalEntry(workspaceId, date)).toBeNull();
      });
    });

    describe("habits", () => {
      test("are added, changed, ticked off by date and deleted with their days", async () => {
        const id = randomUUID();
        expect(
          await data.createHabit({
            id,
            workspaceId,
            name: "Read",
            days: [1, 3, 5],
            color: "green",
          }),
        ).toMatchObject({ id, name: "Read", days: [1, 3, 5], color: "green" });
        expect(
          await data.updateHabit(id, {
            name: "Read 20 minutes",
            days: [1, 2, 3, 4, 5, 6, 7],
            color: "blue",
          }),
        ).toMatchObject({
          name: "Read 20 minutes",
          days: [1, 2, 3, 4, 5, 6, 7],
        });

        await data.setHabitCheck(id, "2030-02-01", true);
        await data.setHabitCheck(id, "2030-02-02", true);
        await data.setHabitCheck(id, "2030-02-02", true);
        await data.setHabitCheck(id, "2030-02-03", true);
        await data.setHabitCheck(id, "2030-02-03", false);
        expect(
          (
            await data.listHabitChecks(workspaceId, "2030-02-02", "2030-02-28")
          ).filter((check) => check.habitId === id),
        ).toEqual([{ habitId: id, date: "2030-02-02" }]);

        await data.deleteHabit(id);
        expect(
          (await data.listHabits(workspaceId)).map((habit) => habit.id),
        ).not.toContain(id);
        expect(
          (
            await data.listHabitChecks(workspaceId, "2030-01-01", "2030-12-31")
          ).filter((check) => check.habitId === id),
        ).toEqual([]);
        await expect(
          data.setHabitCheck(id, "2030-02-04", true),
        ).rejects.toThrow();
      });

      test("a deleted habit can be put back as it was", async () => {
        const id = randomUUID();
        const restored = await data.createHabit({
          id,
          workspaceId,
          name: "Stretch",
          days: [6, 7],
          color: "amber",
          createdAt: "2030-01-05T08:00:00.000Z",
        });
        expect(restored.createdAt).toBe("2030-01-05T08:00:00.000Z");
        await data.deleteHabit(id);
      });
    });

    describe("outside calendars", () => {
      test("are added, read, renamed and removed, keeping what was last read", async () => {
        const id = randomUUID();
        const added = await data.createCalendarFeed({
          id,
          workspaceId,
          name: "Uni",
          url: "https://example.com/uni.ics",
          color: "green",
        });
        expect(added).toMatchObject({
          id,
          name: "Uni",
          url: "https://example.com/uni.ics",
          color: "green",
          events: [],
          syncedAt: null,
          error: null,
        });

        const events = [
          {
            id: "a:2030-01-02:540",
            title: "Lecture",
            date: "2030-01-02",
            startMinute: 540,
            endMinute: 600,
            location: "Room 1",
          },
          {
            id: "b:2030-01-03",
            title: "Holiday",
            date: "2030-01-03",
            startMinute: null,
            endMinute: null,
            location: "",
          },
        ];
        await data.recordCalendarSync(id, {
          syncedAt: "2030-01-01T10:00:00.000Z",
          events,
        });
        const failed = await data.recordCalendarSync(id, {
          syncedAt: "2030-01-01T10:30:00.000Z",
          error: "The calendar could not be reached.",
        });
        expect(failed).toMatchObject({
          events,
          syncedAt: "2030-01-01T10:30:00.000Z",
          error: "The calendar could not be reached.",
        });
        expect(
          (
            await data.recordCalendarSync(id, {
              syncedAt: "2030-01-01T11:00:00.000Z",
              events: [],
            })
          ).error,
        ).toBeNull();

        expect(
          await data.updateCalendarFeed(id, { name: "University" }),
        ).toMatchObject({ name: "University", color: "green" });
        expect(
          (await data.listCalendarFeeds(workspaceId)).map((feed) => feed.id),
        ).toContain(id);
        await data.deleteCalendarFeed(id);
        expect(
          (await data.listCalendarFeeds(workspaceId)).map((feed) => feed.id),
        ).not.toContain(id);
      });
    });

    describe("reminders", () => {
      test("are kept on events, tasks and exams, and an update without one keeps it", async () => {
        const eventId = randomUUID();
        const event = await data.createEvent({
          id: eventId,
          workspaceId,
          title: "Dentist",
          date: "2030-03-04",
          startMinute: 600,
          endMinute: 630,
          location: "",
          notes: "",
          color: "blue",
          reminder: 15,
        });
        expect(event.reminder).toBe(15);
        const { reminder: _kept, ...withoutReminder } = event;
        expect(
          (
            await data.updateEvent(eventId, {
              ...withoutReminder,
              title: "Doctor",
            })
          ).reminder,
        ).toBe(15);
        expect(
          (
            await data.updateEvent(eventId, {
              ...withoutReminder,
              reminder: null,
            })
          ).reminder,
        ).toBeUndefined();
        await data.deleteEvent(eventId);

        const taskId = randomUUID();
        const task = await data.createTask({
          id: taskId,
          workspaceId,
          title: "Pay rent",
          notes: "",
          priority: "none",
          dueDate: "2030-03-01",
          dueTime: null,
          projectId: null,
          examId: null,
          parentId: null,
          reminder: 0,
        });
        expect(task.reminder).toBe(0);
        expect((await data.updateTask(taskId, { reminder: 60 })).reminder).toBe(
          60,
        );
        expect(
          (await data.updateTask(taskId, { title: "Rent" })).reminder,
        ).toBe(60);
        await data.deleteTask(taskId);

        const examId = randomUUID();
        const exam = await data.createExam({
          id: examId,
          workspaceId,
          subject: "Law",
          date: "2030-05-01",
          time: "09:00",
          location: "",
          notes: "",
          reminder: 1440,
        });
        expect(exam.reminder).toBe(1440);
        const { reminder: _examKept, ...examDraft } = exam;
        expect(
          (
            await data.updateExam(examId, {
              ...examDraft,
              subject: "Civil law",
            })
          ).reminder,
        ).toBe(1440);
        await data.deleteExam(examId);
      });

      test("refuse a reminder more than two days before", async () => {
        await expect(
          data.createExam({
            id: randomUUID(),
            workspaceId,
            subject: "Law",
            date: "2030-05-01",
            time: null,
            location: "",
            notes: "",
            reminder: 5000,
          }),
        ).rejects.toThrow("Could not add the exam.");
      });

      test("are sent once: those sent are remembered", async () => {
        const first = `test:${randomUUID()}`;
        const second = `test:${randomUUID()}`;

        expect(await data.unsentReminders([first, second])).toEqual([
          first,
          second,
        ]);
        await data.markRemindersSent([first]);
        await data.markRemindersSent([first]);
        expect(await data.unsentReminders([first, second])).toEqual([second]);
        expect(await data.unsentReminders([])).toEqual([]);
      });
    });

    describe("repeating tasks", () => {
      const base = {
        notes: "Bins out by 8",
        priority: "high" as const,
        dueTime: "07:30",
        projectId: null,
        examId: null,
        parentId: null,
      };
      const weekly = {
        frequency: "weekly" as const,
        interval: 1,
        weekdays: [],
        until: null,
      };
      const mine = async (title: string) =>
        (await data.listTasks(workspaceId)).filter(
          (task) => task.title === title,
        );

      test("finishing one adds the next, due on the rule's next date, with its subtasks unticked", async () => {
        const id = randomUUID();
        await data.createTask({
          id,
          workspaceId,
          ...base,
          title: "Take the bins out",
          dueDate: "2030-01-07",
          repeat: weekly,
        });
        await data.createTask({
          id: randomUUID(),
          workspaceId,
          ...base,
          title: "Recycling too",
          dueDate: null,
          dueTime: null,
          parentId: id,
        });
        await data.updateTask((await mine("Recycling too"))[0]?.id ?? "", {
          status: "done",
        });

        const done = await data.updateTask(id, { status: "done" });

        expect(done.status).toBe("done");
        expect(done.repeat).toBeUndefined();
        const [, next] = await mine("Take the bins out");
        expect(next).toMatchObject({
          status: "todo",
          dueDate: "2030-01-14",
          dueTime: "07:30",
          notes: "Bins out by 8",
          priority: "high",
          repeat: weekly,
          repeatOf: id,
        });
        const subtasks = (await data.listTasks(workspaceId)).filter(
          (task) => task.parentId === next?.id,
        );
        expect(subtasks).toMatchObject([
          { title: "Recycling too", status: "todo" },
        ]);

        // Reopening and finishing again adds nothing more.
        await data.updateTask(id, { status: "todo" });
        await data.updateTask(id, { status: "done" });
        expect(await mine("Take the bins out")).toHaveLength(2);
      });

      test("a late one skips the dates that have passed", async () => {
        const id = randomUUID();
        await data.createTask({
          id,
          workspaceId,
          ...base,
          title: "Water the plants",
          dueDate: "2020-01-06",
          repeat: { ...weekly, frequency: "daily" },
        });

        await data.updateTask(id, { status: "done" });

        const [, next] = await mine("Water the plants");
        expect(next?.dueDate).toBe(toLocalDate(new Date()));
      });

      test("one whose repeat has ended adds nothing", async () => {
        const id = randomUUID();
        await data.createTask({
          id,
          workspaceId,
          ...base,
          title: "Last lesson",
          dueDate: "2030-01-07",
          repeat: { ...weekly, until: "2030-01-10" },
        });

        await data.updateTask(id, { status: "done" });

        expect(await mine("Last lesson")).toHaveLength(1);
      });

      test("the rule can be changed and removed", async () => {
        const id = randomUUID();
        await data.createTask({
          id,
          workspaceId,
          ...base,
          title: "Pay rent",
          dueDate: "2030-01-01",
        });

        const monthly = { ...weekly, frequency: "monthly" as const };
        expect((await data.updateTask(id, { repeat: monthly })).repeat).toEqual(
          monthly,
        );
        expect((await data.updateTask(id, { title: "Rent" })).repeat).toEqual(
          monthly,
        );
        expect(
          (await data.updateTask(id, { repeat: null })).repeat,
        ).toBeUndefined();
      });
    });

    describe("exams", () => {
      const examId = randomUUID();
      const taskId = randomUUID();
      const draft = {
        subject: "Algorithms",
        date: "2026-12-10",
        time: "09:00",
        location: "Hall A",
        notes: "",
      };

      test("an exam is created and listed", async () => {
        const created = await data.createExam({
          id: examId,
          workspaceId,
          ...draft,
        });

        expect(created).toMatchObject({ id: examId, ...draft });
        expect(await data.listExams(workspaceId)).toEqual([created]);
      });

      test("an exam needs only a subject and a date", async () => {
        const id = randomUUID();
        const created = await data.createExam({
          id,
          workspaceId,
          subject: "Statistics",
          date: "2026-12-12",
          time: null,
          location: "",
          notes: "",
        });

        expect(created).toMatchObject({ time: null, location: "" });
        await data.deleteExam(id);
      });

      test("an exam can be edited", async () => {
        const saved = await data.updateExam(examId, {
          ...draft,
          date: "2026-12-11",
          time: null,
        });

        expect(saved).toMatchObject({ date: "2026-12-11", time: null });
      });

      test("refuses a blank subject, and saving an exam that is not there", async () => {
        await expect(
          data.createExam({
            id: randomUUID(),
            workspaceId,
            ...draft,
            subject: "  ",
          }),
        ).rejects.toThrow("Could not add the exam.");
        await expect(data.updateExam(randomUUID(), draft)).rejects.toThrow(
          "Could not save the exam.",
        );
      });

      test("a task can be linked to an exam, and unlinked", async () => {
        const created = await data.createTask({
          id: taskId,
          workspaceId,
          title: "Revise graphs",
          notes: "",
          priority: "none",
          dueDate: null,
          dueTime: null,
          projectId: null,
          examId,
          parentId: null,
        });
        expect(created.examId).toBe(examId);

        expect((await data.updateTask(taskId, { examId: null })).examId).toBe(
          null,
        );
        expect((await data.updateTask(taskId, { examId })).examId).toBe(examId);
      });

      test("refuses to link a task to an exam that is not there", async () => {
        await expect(
          data.updateTask(taskId, { examId: randomUUID() }),
        ).rejects.toThrow("Could not save the task.");
      });

      test("deleting an exam keeps its tasks, without the link", async () => {
        await data.deleteExam(examId);

        const tasks = await data.listTasks(workspaceId);
        expect(await data.listExams(workspaceId)).toEqual([]);
        expect(tasks.find((task) => task.id === taskId)).toMatchObject({
          title: "Revise graphs",
          examId: null,
        });
        await data.deleteTask(taskId);
      });
    });

    describe("events", () => {
      const eventId = randomUUID();
      const draft = {
        title: "Dentist",
        date: "2026-11-20",
        startMinute: 600,
        endMinute: 645,
        location: "",
        notes: "",
        color: "rose" as const,
      };

      test("a repeating event keeps its rule, which an update can keep, change or stop", async () => {
        const seriesId = randomUUID();
        const repeat = {
          frequency: "weekly" as const,
          interval: 2,
          weekdays: [1, 3] as (1 | 3)[],
          until: "2027-01-31",
          skipped: ["2026-11-25"],
        };
        const created = await data.createEvent({
          id: seriesId,
          workspaceId,
          ...draft,
          title: "Seminar",
          repeat,
        });
        expect(created.repeat).toEqual(repeat);

        const { repeat: _kept, ...withoutRepeat } = created;
        const renamed = await data.updateEvent(seriesId, {
          ...withoutRepeat,
          title: "Seminar 2",
        });
        expect(renamed.repeat).toEqual(repeat);

        const stopped = await data.updateEvent(seriesId, {
          ...withoutRepeat,
          repeat: null,
        });
        expect(stopped.repeat).toBeUndefined();
        await data.deleteEvent(seriesId);
      });

      test("an event is created and listed", async () => {
        const created = await data.createEvent({
          id: eventId,
          workspaceId,
          ...draft,
        });

        expect(created).toMatchObject({ id: eventId, ...draft });
        expect(await data.listEvents(workspaceId)).toEqual([created]);
      });

      test("an event can be edited into one that takes the whole day", async () => {
        const saved = await data.updateEvent(eventId, {
          ...draft,
          title: "Trip",
          startMinute: null,
          endMinute: null,
        });

        expect(saved).toMatchObject({
          title: "Trip",
          startMinute: null,
          endMinute: null,
        });
      });

      test("refuses a blank title, half a time, and an end before the start", async () => {
        const create = (change: Partial<typeof draft> | object) =>
          data.createEvent({
            id: randomUUID(),
            workspaceId,
            ...draft,
            ...change,
          });

        await expect(create({ title: " " })).rejects.toThrow(
          "Could not add the event.",
        );
        await expect(create({ endMinute: null })).rejects.toThrow(
          "Could not add the event.",
        );
        await expect(create({ endMinute: 500 })).rejects.toThrow(
          "Could not add the event.",
        );
        await expect(data.updateEvent(randomUUID(), draft)).rejects.toThrow(
          "Could not save the event.",
        );
      });

      test("an event can be deleted", async () => {
        await data.deleteEvent(eventId);

        expect(await data.listEvents(workspaceId)).toEqual([]);
      });
    });

    describe("imported files", () => {
      const fileId = randomUUID();
      const file = {
        storedName: `${randomUUID()}.pdf`,
        originalName: "Syllabus 2026.pdf",
        size: 48213,
        kind: "pdf" as const,
      };

      test("are added as documents that say what was imported", async () => {
        const created = await data.createFileDocument({
          id: fileId,
          workspaceId,
          title: "Syllabus 2026",
          file,
          text: "Week one: introduction",
        });

        expect(created).toMatchObject({
          id: fileId,
          title: "Syllabus 2026",
          type: "file",
          folderId: null,
          file,
        });
        expect(
          (await data.listDocuments(workspaceId)).find(
            (document) => document.id === fileId,
          ),
        ).toMatchObject({ type: "file", file });
      });

      test("give the text found in them to search", async () => {
        const texts = await data.listDocumentTexts(workspaceId);

        expect(texts.find((item) => item.id === fileId)?.text).toBe(
          "Week one: introduction",
        );
      });

      test("have no content of their own to save", async () => {
        await expect(
          data.saveDocumentContent(fileId, createEmptyDocument()),
        ).rejects.toThrow("Could not save the document.");
      });

      test("keep their stored file listed until deleted for good", async () => {
        expect(await data.listStoredFileNames(workspaceId)).toContain(
          file.storedName,
        );

        await data.trashDocument(fileId);
        expect(await data.listStoredFileNames(workspaceId)).toContain(
          file.storedName,
        );
        expect((await data.listTrash(workspaceId))[0]).toMatchObject({
          id: fileId,
          file,
        });

        await data.deleteDocumentForever(fileId);
        expect(await data.listStoredFileNames(workspaceId)).not.toContain(
          file.storedName,
        );
      });

      test("refuse a folder that is not there", async () => {
        await expect(
          data.createFileDocument({
            id: randomUUID(),
            workspaceId,
            title: "Lost",
            folderId: randomUUID(),
            file: { ...file, storedName: `${randomUUID()}.pdf` },
            text: "",
          }),
        ).rejects.toThrow("Could not add the file.");
      });
    });

    describe("document links", () => {
      const documentId = randomUUID();
      const otherId = randomUUID();
      const taskId = randomUUID();
      const subtaskId = randomUUID();
      const eventId = randomUUID();
      const examId = randomUUID();
      const task = {
        notes: "",
        priority: "none" as const,
        dueDate: null,
        dueTime: null,
        projectId: null,
        examId: null,
        parentId: null,
      };

      beforeAll(async () => {
        await data.createDocument({ id: documentId, workspaceId });
        await data.createDocument({ id: otherId, workspaceId });
        await data.createTask({
          id: taskId,
          workspaceId,
          ...task,
          title: "Essay",
        });
        await data.createTask({
          id: subtaskId,
          workspaceId,
          ...task,
          title: "Sources",
          parentId: taskId,
        });
        await data.createEvent({
          id: eventId,
          workspaceId,
          title: "Lecture",
          date: "2026-11-20",
          startMinute: 600,
          endMinute: 660,
          location: "",
          notes: "",
          color: "blue",
        });
        await data.createExam({
          id: examId,
          workspaceId,
          subject: "History",
          date: "2026-12-01",
          time: null,
          location: "",
          notes: "",
        });
      });

      const mine = async () =>
        (await data.listDocumentLinks(workspaceId)).filter((link) =>
          [documentId, otherId].some((id) => id === link.documentId),
        );

      test("link a document to several things, and each thing to several documents", async () => {
        await data.linkDocument({ documentId, kind: "task", targetId: taskId });
        await data.linkDocument({
          documentId,
          kind: "event",
          targetId: eventId,
        });
        await data.linkDocument({ documentId, kind: "exam", targetId: examId });
        await data.linkDocument({
          documentId: otherId,
          kind: "exam",
          targetId: examId,
        });
        // Twice is the same as once.
        await data.linkDocument({ documentId, kind: "task", targetId: taskId });

        expect(await mine()).toEqual([
          { documentId, kind: "task", targetId: taskId },
          { documentId, kind: "event", targetId: eventId },
          { documentId, kind: "exam", targetId: examId },
          { documentId: otherId, kind: "exam", targetId: examId },
        ]);
      });

      test("refuse a link to something that is not there", async () => {
        await expect(
          data.linkDocument({
            documentId,
            kind: "task",
            targetId: randomUUID(),
          }),
        ).rejects.toThrow("Could not link the document.");
        await expect(
          data.linkDocument({
            documentId: randomUUID(),
            kind: "exam",
            targetId: examId,
          }),
        ).rejects.toThrow("Could not link the document.");
      });

      test("can be removed one at a time", async () => {
        await data.unlinkDocument({
          documentId: otherId,
          kind: "exam",
          targetId: examId,
        });

        expect((await mine()).some((link) => link.documentId === otherId)).toBe(
          false,
        );
      });

      test("hide while the document is in the trash, and come back with it", async () => {
        await data.trashDocument(documentId);
        expect(await mine()).toEqual([]);
        await expect(
          data.linkDocument({ documentId, kind: "task", targetId: taskId }),
        ).rejects.toThrow("Could not link the document.");

        await data.restoreDocument(documentId);
        expect(await mine()).toHaveLength(3);
      });

      test("go when what they point at is deleted, and the document stays", async () => {
        await data.linkDocument({
          documentId,
          kind: "task",
          targetId: subtaskId,
        });
        await data.deleteTask(taskId);
        await data.deleteEvent(eventId);
        expect(await mine()).toEqual([
          { documentId, kind: "exam", targetId: examId },
        ]);

        await data.deleteExam(examId);
        expect(await mine()).toEqual([]);
        expect(
          (await data.listDocuments(workspaceId)).map(
            (document) => document.id,
          ),
        ).toContain(documentId);
      });

      test("go when the document is deleted for good", async () => {
        const examAgain = randomUUID();
        await data.createExam({
          id: examAgain,
          workspaceId,
          subject: "Law",
          date: "2026-12-02",
          time: null,
          location: "",
          notes: "",
        });
        await data.linkDocument({
          documentId,
          kind: "exam",
          targetId: examAgain,
        });
        await data.linkDocument({
          documentId: otherId,
          kind: "exam",
          targetId: examAgain,
        });
        await data.trashDocument(documentId);
        await data.deleteDocumentForever(documentId);
        await data.trashDocument(otherId);
        await data.emptyTrash(workspaceId);

        // A document made again with the same id starts without links.
        await data.createDocument({ id: documentId, workspaceId });
        expect(await mine()).toEqual([]);
        await data.trashDocument(documentId);
        await data.deleteDocumentForever(documentId);
        await data.deleteExam(examAgain);
      });
    });

    describe("timetables", () => {
      const timetableId = randomUUID();
      const entryId = randomUUID();
      const draft = {
        title: "Algorithms",
        day: 1 as const,
        startMinute: 540,
        endMinute: 630,
        location: "Room 2.1",
        color: "green" as const,
      };

      test("are created with the chosen days and hours", async () => {
        const created = await data.createTimetable({
          id: timetableId,
          workspaceId,
          name: "Semester 1",
          days: [1, 2, 3, 4, 5],
          startHour: 8,
          endHour: 18,
        });

        expect(created).toEqual({
          id: timetableId,
          name: "Semester 1",
          days: [1, 2, 3, 4, 5],
          startHour: 8,
          endHour: 18,
        });
        expect(await data.listTimetables(workspaceId)).toEqual([created]);
      });

      test("can be customised", async () => {
        const saved = await data.updateTimetable(timetableId, {
          name: "Spring",
          days: [1, 2, 3, 4, 5, 6],
          startHour: 7,
          endHour: 22,
        });

        expect(saved).toEqual({
          id: timetableId,
          name: "Spring",
          days: [1, 2, 3, 4, 5, 6],
          startHour: 7,
          endHour: 22,
        });
      });

      test("refuse hours that end before they start", async () => {
        await expect(
          data.updateTimetable(timetableId, {
            name: "Spring",
            days: [1],
            startHour: 18,
            endHour: 9,
          }),
        ).rejects.toThrow("Could not save the timetable.");
      });

      test("hold entries that can be added, edited and removed", async () => {
        const created = await data.createTimetableEntry({
          id: entryId,
          timetableId,
          ...draft,
        });
        const moved = await data.updateTimetableEntry(entryId, {
          ...draft,
          day: 3,
          startMinute: 600,
          endMinute: 690,
        });
        const listed = await data.listTimetableEntries(timetableId);
        await data.deleteTimetableEntry(entryId);

        expect(created).toEqual({ id: entryId, timetableId, ...draft });
        expect(moved).toEqual({
          id: entryId,
          timetableId,
          ...draft,
          day: 3,
          startMinute: 600,
          endMinute: 690,
        });
        expect(listed).toEqual([moved]);
        expect(await data.listTimetableEntries(timetableId)).toEqual([]);
      });

      test("refuse an entry that ends before it starts", async () => {
        await expect(
          data.createTimetableEntry({
            id: randomUUID(),
            timetableId,
            ...draft,
            startMinute: 600,
            endMinute: 540,
          }),
        ).rejects.toThrow("Could not add the entry.");
      });

      test("refuse an entry for a timetable that does not exist", async () => {
        await expect(
          data.createTimetableEntry({
            id: randomUUID(),
            timetableId: randomUUID(),
            ...draft,
          }),
        ).rejects.toThrow("Could not add the entry.");
      });

      test("take their entries with them when deleted", async () => {
        await data.createTimetableEntry({
          id: randomUUID(),
          timetableId,
          ...draft,
        });

        await data.deleteTimetable(timetableId);

        expect(await data.listTimetables(workspaceId)).toEqual([]);
        expect(await data.listTimetableEntries(timetableId)).toEqual([]);
      });
    });
  });
}
