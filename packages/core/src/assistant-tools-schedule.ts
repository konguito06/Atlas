import { z } from "zod";
import {
  changesSomething,
  color,
  count,
  date,
  endTime,
  entryDraftOf,
  eventDraftOf,
  findEntry,
  findEvent,
  findExam,
  findTask,
  findTimetable,
  id,
  linksTo,
  lowerFirst,
  minutesOf,
  quoted,
  reminderInput,
  repeatInput,
  restoreLinks,
  ruleOf,
  time,
  timetableSettingsOf,
  tool,
} from "./assistant-tool";
import { formatLocalDate } from "./dates";
import { eventOccursOn, validateEvent } from "./events";
import { describeRepeat } from "./recurrence";
import { describeReminder } from "./reminders";

import {
  minutesToTime,
  validateTimetable,
  validateTimetableEntry,
  WEEKDAYS,
  type Weekday,
  weekdayName,
} from "./timetables";

// Tools that add, change and delete calendar events, timetables and the
// classes in a timetable.

const weekday = z
  .union(WEEKDAYS.map((day) => z.literal(day)))
  .describe("1 is Monday, 7 is Sunday");

function span(start: number | null, end: number | null): string {
  return start === null || end === null
    ? "all day"
    : `${minutesToTime(start)} to ${minutesToTime(end)}`;
}

function dayNames(days: Weekday[]): string {
  return [...days]
    .sort((a, b) => a - b)
    .map((day) => weekdayName(day, "short"))
    .join(", ");
}

export const SCHEDULE_TOOLS = [
  tool({
    name: "create_event",
    doing: "Adding an event",
    description:
      "Adds an event to the calendar on a date, with a start and end time or for the whole day. With repeat, it repeats from that date: every few days, weeks (on chosen weekdays), months or years, until a date or forever. The person is asked to allow it first, so only call it when they asked for something to be scheduled.",
    input: z.object({
      title: z.string().min(1).max(100),
      date,
      startTime: time.optional(),
      endTime: endTime.optional(),
      location: z.string().max(100).optional(),
      notes: z.string().max(5000).optional(),
      color: color.optional(),
      repeat: repeatInput.optional(),
      reminder: reminderInput.optional(),
      taskId: id
        .optional()
        .describe("Makes it a time block for this task (from list_tasks)"),
      examId: id
        .optional()
        .describe(
          "Makes it a time block to study for this exam (from list_exams)",
        ),
    }),
    summary: async (
      {
        title,
        date: on,
        startTime,
        endTime: end,
        repeat,
        reminder,
        taskId,
        examId,
      },
      context,
    ) =>
      `Add the event ${quoted(title)} on ${formatLocalDate(on, context.today)}, ${
        startTime && end ? `${startTime} to ${end}` : "all day"
      }${repeat ? `, repeating ${lowerFirst(describeRepeat(on, ruleOf(repeat), context.today))}` : ""}${
        reminder != null
          ? `, reminding you ${lowerFirst(describeReminder(reminder))}`
          : ""
      }${
        taskId
          ? `, for the task ${quoted((await findTask(context, taskId)).title)}`
          : examId
            ? `, to study for ${quoted((await findExam(context, examId)).subject)}`
            : ""
      }`,
    async run(input, context) {
      const checked = validateEvent({
        title: input.title,
        date: input.date,
        startMinute: input.startTime ? minutesOf(input.startTime) : null,
        endMinute: input.endTime ? minutesOf(input.endTime) : null,
        location: input.location ?? "",
        notes: input.notes ?? "",
        color: input.color ?? "blue",
        repeat: input.repeat ? { ...ruleOf(input.repeat), skipped: [] } : null,
        reminder: input.reminder ?? null,
        taskId: input.taskId ?? null,
        examId: input.examId ?? null,
      });
      if (!checked.ok) throw new Error(checked.message);
      const created = await context.data.createEvent({
        id: crypto.randomUUID(),
        workspaceId: context.workspaceId,
        ...checked.value,
      });
      context.onUndo?.(() => context.data.deleteEvent(created.id));
      return { added: true, id: created.id, title: created.title };
    },
  }),

  tool({
    name: "update_event",
    doing: "Updating an event",
    description:
      "Changes an event, by the id that get_schedule or search_workspace returned: title, date, times, place, notes, colour or how it repeats (repeat null stops it repeating). For a repeating event this changes the whole series, and date is the series' first date. To make it last all day, set allDay to true; to give an all-day event times, pass both startTime and endTime. Pass only what changes. The person is asked to allow it first.",
    input: z
      .object({
        id,
        title: z.string().min(1).max(100).optional(),
        date: date.optional(),
        startTime: time.optional(),
        endTime: endTime.optional(),
        allDay: z.literal(true).optional(),
        location: z.string().max(100).optional(),
        notes: z.string().max(5000).optional(),
        color: color.optional(),
        repeat: repeatInput.nullable().optional(),
        reminder: reminderInput.optional(),
        taskId: id
          .nullable()
          .optional()
          .describe(
            "The task it is time for; null makes it an event of its own",
          ),
        examId: id
          .nullable()
          .optional()
          .describe(
            "The exam it is time for; null makes it an event of its own",
          ),
      })
      .refine(changesSomething, { message: "Say what to change." })
      .refine(
        (change) => !(change.allDay && (change.startTime || change.endTime)),
        {
          message: "An all-day event has no times.",
        },
      ),
    summary: async (change, context) => {
      const event = await findEvent(context, change.id);
      const parts = [
        change.title !== undefined && `rename it to ${quoted(change.title)}`,
        change.date !== undefined &&
          `move it to ${formatLocalDate(change.date, context.today)}`,
        change.allDay && "make it all day",
        (change.startTime !== undefined || change.endTime !== undefined) &&
          `make it ${change.startTime ?? minutesToTime(event.startMinute ?? 0)} to ${
            change.endTime ?? minutesToTime(event.endMinute ?? 0)
          }`,
        change.location !== undefined &&
          (change.location.trim()
            ? `set the place to ${quoted(change.location)}`
            : "remove the place"),
        change.notes !== undefined &&
          (change.notes.trim() ? "replace its notes" : "clear its notes"),
        change.color !== undefined && `make it ${change.color}`,
        change.reminder !== undefined &&
          (change.reminder === null
            ? "remove its reminder"
            : `remind you ${lowerFirst(describeReminder(change.reminder))}`),
        change.repeat === null && "stop it repeating",
        change.repeat &&
          `make it repeat ${lowerFirst(
            describeRepeat(
              change.date ?? event.date,
              ruleOf(change.repeat),
              context.today,
            ),
          )}`,
      ].filter(Boolean);
      return `Change the ${event.repeat ? "repeating event" : "event"} ${quoted(event.title)} ${event.repeat ? "from" : "on"} ${formatLocalDate(
        event.date,
        context.today,
      )}: ${parts.join(", ")}`;
    },
    async run({ id: eventId, ...change }, context) {
      const event = await findEvent(context, eventId);
      const startMinute = change.allDay
        ? null
        : change.startTime
          ? minutesOf(change.startTime)
          : event.startMinute;
      const endMinute = change.allDay
        ? null
        : change.endTime
          ? minutesOf(change.endTime)
          : event.endMinute;
      const checked = validateEvent({
        title: change.title ?? event.title,
        date: change.date ?? event.date,
        startMinute,
        endMinute,
        location: change.location ?? event.location,
        notes: change.notes ?? event.notes,
        color: change.color ?? event.color,
        reminder:
          change.reminder === undefined
            ? (event.reminder ?? null)
            : change.reminder,
        taskId:
          change.taskId === undefined ? (event.taskId ?? null) : change.taskId,
        examId:
          change.examId === undefined ? (event.examId ?? null) : change.examId,
        repeat:
          change.repeat === undefined
            ? (event.repeat ?? null)
            : change.repeat === null
              ? null
              : {
                  ...ruleOf(change.repeat),
                  skipped: event.repeat?.skipped ?? [],
                },
      });
      if (!checked.ok) throw new Error(checked.message);
      const saved = await context.data.updateEvent(eventId, checked.value);
      context.onUndo?.(async () => {
        await context.data.updateEvent(eventId, eventDraftOf(event));
      });
      return {
        saved: true,
        title: saved.title,
        date: saved.date,
        time: span(saved.startMinute, saved.endMinute),
      };
    },
  }),

  tool({
    name: "delete_event",
    doing: "Deleting an event",
    description:
      "Deletes an event for good, by the id that get_schedule or search_workspace returned. For a repeating event, pass onlyDate to delete just that occurrence; without it the whole series goes. The person is asked to allow it first.",
    input: z.object({
      id,
      onlyDate: date
        .optional()
        .describe("For a repeating event: the one date to delete"),
    }),
    summary: async ({ id: eventId, onlyDate }, context) => {
      const event = await findEvent(context, eventId);
      if (onlyDate) {
        return `Delete ${quoted(event.title)} on ${formatLocalDate(
          onlyDate,
          context.today,
        )} only; the rest of the series stays`;
      }
      return event.repeat
        ? `Delete the repeating event ${quoted(event.title)} (${lowerFirst(
            describeRepeat(event.date, event.repeat, context.today),
          )}), every occurrence`
        : `Delete the event ${quoted(event.title)} on ${formatLocalDate(
            event.date,
            context.today,
          )}, ${span(event.startMinute, event.endMinute)}.`;
    },
    async run({ id: eventId, onlyDate }, context) {
      const event = await findEvent(context, eventId);
      if (onlyDate) {
        if (!event.repeat || !eventOccursOn(event, onlyDate)) {
          throw new Error("That event does not happen on that date.");
        }
        await context.data.updateEvent(eventId, {
          ...eventDraftOf(event),
          repeat: {
            ...event.repeat,
            skipped: [...event.repeat.skipped, onlyDate],
          },
        });
        context.onUndo?.(async () => {
          await context.data.updateEvent(eventId, eventDraftOf(event));
        });
        return { deleted: true, title: event.title, date: onlyDate };
      }
      const links = await linksTo(context, "event", [event.id]);
      await context.data.deleteEvent(eventId);
      context.onUndo?.(async () => {
        await context.data.createEvent({
          id: event.id,
          workspaceId: context.workspaceId,
          ...eventDraftOf(event),
        });
        await restoreLinks(context, links);
      });
      return { deleted: true, title: event.title };
    },
  }),

  tool({
    name: "create_timetable",
    doing: "Adding a timetable",
    description:
      "Adds a weekly timetable, such as a semester's classes, with the weekdays and hours it shows. Classes are added to it with create_timetable_class. The person is asked to allow it first.",
    input: z.object({
      name: z.string().min(1).max(100),
      days: z.array(weekday).min(1).default([1, 2, 3, 4, 5]),
      startHour: z.number().int().min(0).max(23).default(8),
      endHour: z.number().int().min(1).max(24).default(20),
    }),
    summary: ({ name, days, startHour, endHour }) =>
      `Add the timetable ${quoted(name)} (${dayNames(days)}, ${startHour}:00 to ${endHour}:00)`,
    async run(input, context) {
      const checked = validateTimetable(input);
      if (!checked.ok) throw new Error(checked.message);
      const created = await context.data.createTimetable({
        id: crypto.randomUUID(),
        workspaceId: context.workspaceId,
        ...checked.value,
      });
      context.onUndo?.(() => context.data.deleteTimetable(created.id));
      return { added: true, id: created.id, name: created.name };
    },
  }),

  tool({
    name: "update_timetable",
    doing: "Updating a timetable",
    description:
      "Renames a timetable or changes the weekdays and hours it shows, by the id that list_timetables returned. Pass only what changes. The person is asked to allow it first.",
    input: z
      .object({
        id,
        name: z.string().min(1).max(100).optional(),
        days: z.array(weekday).min(1).optional(),
        startHour: z.number().int().min(0).max(23).optional(),
        endHour: z.number().int().min(1).max(24).optional(),
      })
      .refine(changesSomething, { message: "Say what to change." }),
    summary: async (change, context) => {
      const timetable = await findTimetable(context, change.id);
      const parts = [
        change.name !== undefined && `rename it to ${quoted(change.name)}`,
        change.days !== undefined && `show ${dayNames(change.days)}`,
        (change.startHour !== undefined || change.endHour !== undefined) &&
          `cover ${change.startHour ?? timetable.startHour}:00 to ${
            change.endHour ?? timetable.endHour
          }:00`,
      ].filter(Boolean);
      return `Change the timetable ${quoted(timetable.name)}: ${parts.join(", ")}`;
    },
    async run({ id: timetableId, ...change }, context) {
      const timetable = await findTimetable(context, timetableId);
      const checked = validateTimetable({
        name: change.name ?? timetable.name,
        days: change.days ?? timetable.days,
        startHour: change.startHour ?? timetable.startHour,
        endHour: change.endHour ?? timetable.endHour,
      });
      if (!checked.ok) throw new Error(checked.message);
      const saved = await context.data.updateTimetable(
        timetableId,
        checked.value,
      );
      context.onUndo?.(async () => {
        await context.data.updateTimetable(
          timetableId,
          timetableSettingsOf(timetable),
        );
      });
      return { saved: true, name: saved.name };
    },
  }),

  tool({
    name: "delete_timetable",
    doing: "Deleting a timetable",
    description:
      "Deletes a timetable for good, with all its classes, by the id that list_timetables returned. The person is asked to allow it first.",
    input: z.object({ id }),
    summary: async ({ id: timetableId }, context) => {
      const timetable = await findTimetable(context, timetableId);
      const classes = (await context.data.listTimetableEntries(timetableId))
        .length;
      return `Delete the timetable ${quoted(timetable.name)}${
        classes ? ` and its ${count(classes, "class", "classes")}` : ""
      }.`;
    },
    async run({ id: timetableId }, context) {
      const timetable = await findTimetable(context, timetableId);
      const classes = await context.data.listTimetableEntries(timetableId);
      await context.data.deleteTimetable(timetableId);
      context.onUndo?.(async () => {
        await context.data.createTimetable({
          id: timetable.id,
          workspaceId: context.workspaceId,
          ...timetableSettingsOf(timetable),
        });
        for (const entry of classes) {
          await context.data.createTimetableEntry({
            id: entry.id,
            timetableId: timetable.id,
            ...entryDraftOf(entry),
          });
        }
      });
      return { deleted: true, name: timetable.name };
    },
  }),

  tool({
    name: "create_timetable_class",
    doing: "Adding a class",
    description:
      "Adds a class that repeats every week to a timetable, by the timetable id that list_timetables returned. The person is asked to allow it first.",
    input: z.object({
      timetableId: id,
      title: z.string().min(1).max(100),
      day: weekday,
      startTime: time,
      endTime,
      location: z.string().max(100).optional(),
      color: color.optional(),
    }),
    summary: async (input, context) => {
      const timetable = await findTimetable(context, input.timetableId);
      return `Add ${quoted(input.title)} to ${quoted(timetable.name)}, every ${weekdayName(
        input.day,
      )} ${input.startTime} to ${input.endTime}`;
    },
    async run(input, context) {
      await findTimetable(context, input.timetableId);
      const checked = validateTimetableEntry({
        title: input.title,
        day: input.day,
        startMinute: minutesOf(input.startTime),
        endMinute: minutesOf(input.endTime),
        location: input.location ?? "",
        color: input.color ?? "blue",
      });
      if (!checked.ok) throw new Error(checked.message);
      const created = await context.data.createTimetableEntry({
        id: crypto.randomUUID(),
        timetableId: input.timetableId,
        ...checked.value,
      });
      context.onUndo?.(() => context.data.deleteTimetableEntry(created.id));
      return { added: true, id: created.id, title: created.title };
    },
  }),

  tool({
    name: "update_timetable_class",
    doing: "Updating a class",
    description:
      "Changes a weekly class, by the id that list_timetables or get_schedule returned: title, weekday, times, place or colour. The change applies to every week. Pass only what changes. The person is asked to allow it first.",
    input: z
      .object({
        id,
        title: z.string().min(1).max(100).optional(),
        day: weekday.optional(),
        startTime: time.optional(),
        endTime: endTime.optional(),
        location: z.string().max(100).optional(),
        color: color.optional(),
      })
      .refine(changesSomething, { message: "Say what to change." }),
    summary: async (change, context) => {
      const entry = await findEntry(context, change.id);
      const parts = [
        change.title !== undefined && `rename it to ${quoted(change.title)}`,
        change.day !== undefined && `move it to ${weekdayName(change.day)}s`,
        (change.startTime !== undefined || change.endTime !== undefined) &&
          `make it ${change.startTime ?? minutesToTime(entry.startMinute)} to ${
            change.endTime ?? minutesToTime(entry.endMinute)
          }`,
        change.location !== undefined &&
          (change.location.trim()
            ? `set the place to ${quoted(change.location)}`
            : "remove the place"),
        change.color !== undefined && `make it ${change.color}`,
      ].filter(Boolean);
      return `Change the class ${quoted(entry.title)} on ${weekdayName(
        entry.day,
      )}s: ${parts.join(", ")}`;
    },
    async run({ id: entryId, ...change }, context) {
      const entry = await findEntry(context, entryId);
      const checked = validateTimetableEntry({
        title: change.title ?? entry.title,
        day: change.day ?? entry.day,
        startMinute: change.startTime
          ? minutesOf(change.startTime)
          : entry.startMinute,
        endMinute: change.endTime ? minutesOf(change.endTime) : entry.endMinute,
        location: change.location ?? entry.location,
        color: change.color ?? entry.color,
      });
      if (!checked.ok) throw new Error(checked.message);
      const saved = await context.data.updateTimetableEntry(
        entryId,
        checked.value,
      );
      context.onUndo?.(async () => {
        await context.data.updateTimetableEntry(entryId, entryDraftOf(entry));
      });
      return { saved: true, title: saved.title };
    },
  }),

  tool({
    name: "delete_timetable_class",
    doing: "Deleting a class",
    description:
      "Deletes a weekly class from its timetable for good, by the id that list_timetables or get_schedule returned. It goes from every week. The person is asked to allow it first.",
    input: z.object({ id }),
    summary: async ({ id: entryId }, context) => {
      const entry = await findEntry(context, entryId);
      return `Delete the class ${quoted(entry.title)} on ${weekdayName(
        entry.day,
      )}s, ${span(entry.startMinute, entry.endMinute)}, from every week.`;
    },
    async run({ id: entryId }, context) {
      const entry = await findEntry(context, entryId);
      await context.data.deleteTimetableEntry(entryId);
      context.onUndo?.(async () => {
        await context.data.createTimetableEntry({
          id: entry.id,
          timetableId: entry.timetableId,
          ...entryDraftOf(entry),
        });
      });
      return { deleted: true, title: entry.title };
    },
  }),
];
