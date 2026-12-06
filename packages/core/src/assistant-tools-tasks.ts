import { z } from "zod";
import {
  changesSomething,
  color,
  count,
  date,
  examDraftOf,
  findExam,
  findProject,
  findTask,
  id,
  linksTo,
  lowerFirst,
  quoted,
  recreateTask,
  reminderInput,
  repeatInput,
  restoreLinks,
  restoreTask,
  ruleOf,
  type ToolContext,
  taskIds,
  time,
  tool,
} from "./assistant-tool";
import { describeDueDate, formatLocalDate } from "./dates";
import { validateExam } from "./exams";
import { describeRepeat } from "./recurrence";
import { describeReminder } from "./reminders";
import {
  EMPTY_TASK_DRAFT,
  PRIORITY_LABELS,
  STATUS_LABELS,
  TASK_PRIORITIES,
  TASK_STATUSES,
  type Task,
  type TaskDraft,
  validateProject,
  validateTask,
} from "./tasks";

// Tools that add, change and delete tasks, subtasks, projects and exams.

/** Task ids grouped by what they point at: their project, or their exam. */
async function linkedTaskIds(
  context: ToolContext,
  key: (task: Task) => string | null,
): Promise<Map<string, string[]>> {
  const groups = new Map<string, string[]>();
  for (const task of await context.data.listTasks(context.workspaceId)) {
    const target = key(task);
    if (target) groups.set(target, [...(groups.get(target) ?? []), task.id]);
  }
  return groups;
}

/** Points tasks back at what they pointed at, skipping any deleted since. */
async function relink(
  context: ToolContext,
  taskIds: string[] = [],
  link: Partial<Pick<TaskDraft, "projectId" | "examId">>,
): Promise<void> {
  const remaining = new Set(
    (await context.data.listTasks(context.workspaceId)).map((task) => task.id),
  );
  for (const taskId of taskIds) {
    if (remaining.has(taskId)) await context.data.updateTask(taskId, link);
  }
}

/** Checks that `parentId` can hold `task` as a subtask. Subtasks do not nest. */
async function checkParent(
  context: ToolContext,
  parentId: string | null,
  task?: Task,
): Promise<Task | undefined> {
  if (!parentId) return undefined;
  const parent = await findTask(context, parentId);
  if (parent.parentId) {
    throw new Error("A subtask cannot have subtasks of its own.");
  }
  if (task) {
    if (parent.id === task.id) {
      throw new Error("A task cannot be its own subtask.");
    }
    const tasks = await context.data.listTasks(context.workspaceId);
    if (tasks.some((other) => other.parentId === task.id)) {
      throw new Error("A task with subtasks cannot become a subtask.");
    }
  }
  return parent;
}

function describeDue(
  dueDate: string | null | undefined,
  dueTime: string | null | undefined,
  today: string,
): string {
  return dueDate
    ? `due ${describeDueDate(dueDate, today)}${dueTime ? ` at ${dueTime}` : ""}`
    : "";
}

async function describeLinks(
  context: ToolContext,
  links: {
    projectId?: string | null;
    examId?: string | null;
    parentId?: string | null;
  },
): Promise<string[]> {
  const parts: string[] = [];
  if (links.parentId) {
    parts.push(
      `as a subtask of ${quoted((await findTask(context, links.parentId)).title)}`,
    );
  }
  if (links.projectId) {
    parts.push(
      `in the project ${quoted((await findProject(context, links.projectId)).name)}`,
    );
  }
  if (links.examId) {
    parts.push(
      `for the exam ${quoted((await findExam(context, links.examId)).subject)}`,
    );
  }
  return parts;
}

const taskLinks = {
  projectId: id
    .nullable()
    .optional()
    .describe("A project id from list_projects; null takes it out"),
  examId: id
    .nullable()
    .optional()
    .describe("An exam id from list_exams; null removes the link"),
  parentId: id
    .nullable()
    .optional()
    .describe(
      "Makes it a subtask of this task id; null makes it a task of its own",
    ),
};

export const TASK_TOOLS = [
  tool({
    name: "create_task",
    doing: "Adding a task",
    description:
      "Adds a task, or a subtask when parentId is given. It can belong to a project and be linked to an exam. The person is asked to allow it first, so only call it when they asked for a task to be added.",
    input: z.object({
      title: z.string().min(1).max(200),
      dueDate: date.optional(),
      dueTime: time.optional(),
      priority: z.enum(TASK_PRIORITIES).optional(),
      notes: z.string().max(5000).optional(),
      projectId: id.optional().describe("A project id from list_projects"),
      examId: id.optional().describe("An exam id from list_exams"),
      parentId: id
        .optional()
        .describe("The task id this is a subtask of, from list_tasks"),
      repeat: repeatInput
        .optional()
        .describe(
          "How it repeats from its due date; finishing it adds the next one",
        ),
      reminder: reminderInput.optional(),
    }),
    summary: async (input, context) =>
      [
        `Add the ${input.parentId ? "subtask" : "task"} ${quoted(input.title)}`,
        describeDue(input.dueDate, input.dueTime, context.today),
        input.repeat &&
          input.dueDate &&
          `repeating ${lowerFirst(
            describeRepeat(input.dueDate, ruleOf(input.repeat), context.today),
          )}`,
        input.reminder != null &&
          input.dueDate &&
          `reminding you ${lowerFirst(describeReminder(input.reminder))}`,
        ...(await describeLinks(context, input)),
      ]
        .filter(Boolean)
        .join(", "),
    async run(input, context) {
      await checkParent(context, input.parentId ?? null);
      if (input.projectId) await findProject(context, input.projectId);
      if (input.examId) await findExam(context, input.examId);
      const draft = validateTask({
        ...EMPTY_TASK_DRAFT,
        title: input.title,
        dueDate: input.dueDate ?? null,
        dueTime: input.dueTime ?? null,
        priority: input.priority ?? "none",
        notes: input.notes ?? "",
        projectId: input.projectId ?? null,
        examId: input.examId ?? null,
        parentId: input.parentId ?? null,
        repeat: input.repeat ? ruleOf(input.repeat) : null,
        reminder: input.dueDate ? (input.reminder ?? null) : null,
      });
      if (!draft.ok) throw new Error(draft.message);
      const created = await context.data.createTask({
        id: crypto.randomUUID(),
        workspaceId: context.workspaceId,
        ...draft.value,
      });
      context.onUndo?.(() => context.data.deleteTask(created.id));
      return { added: true, id: created.id, title: created.title };
    },
  }),

  tool({
    name: "complete_task",
    doing: "Updating a task",
    description:
      "Marks a task as done, or as not done again, by the id that list_tasks returned. The person is asked to allow it first.",
    input: z.object({ id, done: z.boolean().default(true) }),
    summary: async ({ id: taskId, done }, context) =>
      `Mark ${quoted((await findTask(context, taskId)).title)} as ${done ? "done" : "not done"}`,
    async run({ id: taskId, done }, context) {
      const task = await findTask(context, taskId);
      const existing = await taskIds(context);
      const saved = await context.data.updateTask(taskId, {
        status: done ? "done" : "todo",
      });
      context.onUndo?.(() => restoreTask(context, task, existing));
      return { saved: true, title: saved.title, status: saved.status };
    },
  }),

  tool({
    name: "update_task",
    doing: "Updating a task",
    description:
      "Changes anything about a task, by the id that list_tasks returned: title, notes, due date and time, priority, status, project, exam, or which task it is a subtask of. Pass only what changes; null clears a field. The person is asked to allow it first.",
    input: z
      .object({
        id,
        title: z.string().min(1).max(200).optional(),
        notes: z.string().max(5000).optional(),
        dueDate: date.nullable().optional(),
        dueTime: time.nullable().optional(),
        priority: z.enum(TASK_PRIORITIES).optional(),
        status: z.enum(TASK_STATUSES).optional(),
        repeat: repeatInput
          .nullable()
          .optional()
          .describe(
            "How it repeats from its due date; null stops it repeating",
          ),
        reminder: reminderInput.optional(),
        ...taskLinks,
      })
      .refine(changesSomething, { message: "Say what to change." }),
    summary: async (change, context) => {
      const task = await findTask(context, change.id);
      const parts = [
        change.title !== undefined && `rename it to ${quoted(change.title)}`,
        change.notes !== undefined &&
          (change.notes.trim() ? "replace its notes" : "clear its notes"),
        change.dueDate !== undefined &&
          (change.dueDate === null
            ? "remove its due date"
            : `make it due ${describeDueDate(change.dueDate, context.today)}`),
        change.dueTime !== undefined &&
          (change.dueTime === null
            ? "remove its due time"
            : `at ${change.dueTime}`),
        change.priority !== undefined &&
          `set its priority to ${PRIORITY_LABELS[change.priority].toLowerCase()}`,
        change.status !== undefined &&
          `mark it as ${STATUS_LABELS[change.status].toLowerCase()}`,
        change.projectId === null && "take it out of its project",
        change.examId === null && "unlink it from its exam",
        change.parentId === null && "make it a task of its own",
        change.reminder !== undefined &&
          (change.reminder === null
            ? "remove its reminder"
            : `remind you ${lowerFirst(describeReminder(change.reminder))}`),
        change.repeat === null && "stop it repeating",
        change.repeat &&
          `make it repeat ${lowerFirst(
            describeRepeat(
              change.dueDate ?? task.dueDate ?? context.today,
              ruleOf(change.repeat),
              context.today,
            ),
          )}`,
        change.parentId &&
          `make it a subtask of ${quoted((await findTask(context, change.parentId)).title)}`,
        change.projectId &&
          `move it to the project ${quoted((await findProject(context, change.projectId)).name)}`,
        change.examId &&
          `link it to the exam ${quoted((await findExam(context, change.examId)).subject)}`,
      ].filter(Boolean);
      return `Change ${quoted(task.title)}: ${parts.join(", ")}`;
    },
    async run({ id: taskId, status, ...change }, context) {
      const task = await findTask(context, taskId);
      if (change.parentId !== undefined) {
        await checkParent(context, change.parentId, task);
      }
      if (change.projectId) await findProject(context, change.projectId);
      if (change.examId) await findExam(context, change.examId);
      const pick = <Key extends keyof TaskDraft>(key: Key): TaskDraft[Key] =>
        (change[key as keyof typeof change] === undefined
          ? task[key]
          : change[key as keyof typeof change]) as TaskDraft[Key];
      // Checked as a whole, so a time is never left without a date.
      const draft = validateTask({
        title: pick("title"),
        notes: pick("notes"),
        priority: pick("priority"),
        dueDate: pick("dueDate"),
        dueTime:
          change.dueTime === undefined && change.dueDate === null
            ? // Removing the date removes its time too.
              null
            : pick("dueTime"),
        projectId: pick("projectId"),
        examId: pick("examId"),
        parentId: pick("parentId"),
        repeat:
          change.repeat === undefined
            ? (task.repeat ?? null)
            : change.repeat && ruleOf(change.repeat),
        reminder:
          change.reminder === undefined
            ? (task.reminder ?? null)
            : change.reminder,
      });
      if (!draft.ok) throw new Error(draft.message);
      const existing = await taskIds(context);
      context.onUndo?.(() => restoreTask(context, task, existing));
      const saved = await context.data.updateTask(taskId, {
        ...draft.value,
        ...(status ? { status } : {}),
      });
      return {
        saved: true,
        title: saved.title,
        status: saved.status,
        dueDate: saved.dueDate ?? undefined,
        dueTime: saved.dueTime ?? undefined,
        priority: saved.priority,
      };
    },
  }),

  tool({
    name: "delete_task",
    doing: "Deleting a task",
    description:
      "Deletes a task for good, with its subtasks, by the id that list_tasks returned. There is no undo, so only call it when the person asked for the task to be deleted. The person is asked to allow it first.",
    input: z.object({ id }),
    summary: async ({ id: taskId }, context) => {
      const task = await findTask(context, taskId);
      const subtasks = (
        await context.data.listTasks(context.workspaceId)
      ).filter((other) => other.parentId === task.id).length;
      return `Delete the ${task.parentId ? "subtask" : "task"} ${quoted(task.title)}${
        subtasks ? ` and its ${count(subtasks, "subtask")}` : ""
      }.`;
    },
    async run({ id: taskId }, context) {
      const task = await findTask(context, taskId);
      const subtasks = (
        await context.data.listTasks(context.workspaceId)
      ).filter((other) => other.parentId === task.id);
      const links = await linksTo(context, "task", [
        task.id,
        ...subtasks.map((subtask) => subtask.id),
      ]);
      await context.data.deleteTask(taskId);
      context.onUndo?.(async () => {
        await recreateTask(context, task);
        for (const subtask of subtasks) await recreateTask(context, subtask);
        await restoreLinks(context, links);
      });
      return { deleted: true, title: task.title };
    },
  }),

  tool({
    name: "create_project",
    doing: "Adding a project",
    description:
      "Adds a project that tasks can belong to. The person is asked to allow it first.",
    input: z.object({
      name: z.string().min(1).max(100),
      color: color.optional(),
    }),
    summary: ({ name }) => `Add the project ${quoted(name)}`,
    async run({ name, color: chosen }, context) {
      const draft = validateProject({ name, color: chosen ?? "blue" });
      if (!draft.ok) throw new Error(draft.message);
      const created = await context.data.createProject({
        id: crypto.randomUUID(),
        workspaceId: context.workspaceId,
        ...draft.value,
      });
      context.onUndo?.(() => context.data.deleteProject(created.id));
      return { added: true, id: created.id, name: created.name };
    },
  }),

  tool({
    name: "update_project",
    doing: "Updating a project",
    description:
      "Renames a project or changes its colour, by the id that list_projects returned. The person is asked to allow it first.",
    input: z
      .object({
        id,
        name: z.string().min(1).max(100).optional(),
        color: color.optional(),
      })
      .refine(changesSomething, { message: "Say what to change." }),
    summary: async ({ id: projectId, name, color: chosen }, context) => {
      const project = await findProject(context, projectId);
      const parts = [
        name !== undefined && `rename it to ${quoted(name)}`,
        chosen !== undefined && `make it ${chosen}`,
      ].filter(Boolean);
      return `Change the project ${quoted(project.name)}: ${parts.join(", ")}`;
    },
    async run({ id: projectId, name, color: chosen }, context) {
      const project = await findProject(context, projectId);
      const draft = validateProject({
        name: name ?? project.name,
        color: chosen ?? project.color,
      });
      if (!draft.ok) throw new Error(draft.message);
      const saved = await context.data.updateProject(projectId, draft.value);
      context.onUndo?.(async () => {
        await context.data.updateProject(projectId, {
          name: project.name,
          color: project.color,
        });
      });
      return { saved: true, name: saved.name, color: saved.color };
    },
  }),

  tool({
    name: "delete_project",
    doing: "Deleting a project",
    description:
      "Deletes a project, by the id that list_projects returned. Its tasks are kept, without a project. The person is asked to allow it first.",
    input: z.object({ id }),
    summary: async ({ id: projectId }, context) => {
      const project = await findProject(context, projectId);
      const tasks = (await context.data.listTasks(context.workspaceId)).filter(
        (task) => task.projectId === project.id,
      ).length;
      return `Delete the project ${quoted(project.name)}${
        tasks
          ? `; its ${count(tasks, "task")} will be kept without a project`
          : ""
      }`;
    },
    async run({ id: projectId }, context) {
      const project = await findProject(context, projectId);
      const linked = await linkedTaskIds(context, (task) => task.projectId);
      await context.data.deleteProject(projectId);
      context.onUndo?.(async () => {
        await context.data.createProject({
          id: project.id,
          workspaceId: context.workspaceId,
          name: project.name,
          color: project.color,
        });
        await relink(context, linked.get(project.id), {
          projectId: project.id,
        });
      });
      return { deleted: true, name: project.name };
    },
  }),

  tool({
    name: "create_exam",
    doing: "Adding an exam",
    description:
      "Adds an exam with its subject and date. The person is asked to allow it first, so only call it when they asked for an exam to be added.",
    input: z.object({
      subject: z.string().min(1).max(100),
      date,
      time: time.optional(),
      location: z.string().max(100).optional(),
      notes: z.string().max(5000).optional(),
      reminder: reminderInput.optional(),
    }),
    summary: ({ subject, date: on, time: at, reminder }, { today }) =>
      `Add the exam ${quoted(subject)} on ${formatLocalDate(on, today)}${at ? ` at ${at}` : ""}${
        reminder != null
          ? `, reminding you ${lowerFirst(describeReminder(reminder))}`
          : ""
      }`,
    async run(
      { subject, date: on, time: at, location, notes, reminder },
      context,
    ) {
      const draft = validateExam({
        subject,
        date: on,
        time: at ?? null,
        location: location ?? "",
        notes: notes ?? "",
        reminder: reminder ?? null,
      });
      if (!draft.ok) throw new Error(draft.message);
      const created = await context.data.createExam({
        id: crypto.randomUUID(),
        workspaceId: context.workspaceId,
        ...draft.value,
      });
      context.onUndo?.(() => context.data.deleteExam(created.id));
      return { added: true, id: created.id, subject: created.subject };
    },
  }),

  tool({
    name: "update_exam",
    doing: "Updating an exam",
    description:
      "Changes an exam's subject, date, time, place or notes, by the id that list_exams returned. Pass only what changes; null clears the time. The person is asked to allow it first.",
    input: z
      .object({
        id,
        subject: z.string().min(1).max(100).optional(),
        date: date.optional(),
        time: time.nullable().optional(),
        location: z.string().max(100).optional(),
        notes: z.string().max(5000).optional(),
        reminder: reminderInput.optional(),
      })
      .refine(changesSomething, { message: "Say what to change." }),
    summary: async (change, context) => {
      const exam = await findExam(context, change.id);
      const parts = [
        change.subject !== undefined &&
          `rename it to ${quoted(change.subject)}`,
        change.date !== undefined &&
          `move it to ${formatLocalDate(change.date, context.today)}`,
        change.time !== undefined &&
          (change.time === null ? "remove its time" : `at ${change.time}`),
        change.location !== undefined &&
          (change.location.trim()
            ? `set the place to ${quoted(change.location)}`
            : "remove the place"),
        change.notes !== undefined &&
          (change.notes.trim() ? "replace its notes" : "clear its notes"),
        change.reminder !== undefined &&
          (change.reminder === null
            ? "remove its reminder"
            : `remind you ${lowerFirst(describeReminder(change.reminder))}`),
      ].filter(Boolean);
      return `Change the exam ${quoted(exam.subject)}: ${parts.join(", ")}`;
    },
    async run({ id: examId, ...change }, context) {
      const exam = await findExam(context, examId);
      const draft = validateExam({
        subject: change.subject ?? exam.subject,
        date: change.date ?? exam.date,
        time: change.time === undefined ? exam.time : change.time,
        location: change.location ?? exam.location,
        notes: change.notes ?? exam.notes,
        reminder:
          change.reminder === undefined
            ? (exam.reminder ?? null)
            : change.reminder,
      });
      if (!draft.ok) throw new Error(draft.message);
      const saved = await context.data.updateExam(examId, draft.value);
      context.onUndo?.(async () => {
        await context.data.updateExam(examId, examDraftOf(exam));
      });
      return {
        saved: true,
        subject: saved.subject,
        date: saved.date,
        time: saved.time ?? undefined,
      };
    },
  }),

  tool({
    name: "delete_exam",
    doing: "Deleting an exam",
    description:
      "Deletes an exam for good, by the id that list_exams returned. Tasks linked to it are kept. The person is asked to allow it first.",
    input: z.object({ id }),
    summary: async ({ id: examId }, context) => {
      const exam = await findExam(context, examId);
      const tasks = (await context.data.listTasks(context.workspaceId)).filter(
        (task) => task.examId === exam.id,
      ).length;
      return `Delete the exam ${quoted(exam.subject)} on ${formatLocalDate(exam.date, context.today)}${
        tasks ? `; its ${count(tasks, "linked task")} will be kept` : ""
      }.`;
    },
    async run({ id: examId }, context) {
      const exam = await findExam(context, examId);
      const linked = await linkedTaskIds(context, (task) => task.examId);
      const links = await linksTo(context, "exam", [exam.id]);
      await context.data.deleteExam(examId);
      context.onUndo?.(async () => {
        await context.data.createExam({
          id: exam.id,
          workspaceId: context.workspaceId,
          ...examDraftOf(exam),
        });
        await relink(context, linked.get(exam.id), { examId: exam.id });
        await restoreLinks(context, links);
      });
      return { deleted: true, subject: exam.subject };
    },
  }),
];
