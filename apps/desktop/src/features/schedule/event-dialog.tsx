import {
  type AtlasData,
  addDays,
  type CalendarEvent,
  type CalendarEventDraft,
  daysBetween,
  EVENT_LOCATION_MAX_LENGTH,
  EVENT_NOTES_MAX_LENGTH,
  EVENT_TITLE_MAX_LENGTH,
  minutesToTime,
  type RepeatRule,
  TIMETABLE_COLORS,
  type TimetableColor,
  timeToMinutes,
  toLocalDate,
  useCreateEvent,
  useDeleteEvent,
  useExams,
  useTasks,
  useUpdateEvent,
  validateEvent,
} from "@atlas/core";
import { type FormEvent, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { LinkedDocuments } from "@/features/documents/linked-documents";
import { ENTRY_COLORS } from "@/features/timetable/entry-colors";
import { useReminderDefault } from "@/lib/reminder-defaults";
import { cn } from "@/lib/utils";
import { ReminderField } from "./reminder-field";
import { RepeatFields } from "./repeat-fields";

/** Where a new event starts out: the date and hour that were clicked. */
export interface EventStart {
  date: string;
  startMinute: number;
}

interface EventDialogProps {
  data: AtlasData;
  workspaceId: string;
  /** The event to edit; leave out, and pass `start`, to add a new one. */
  event?: CalendarEvent;
  /**
   * For a repeating event, the date of the occurrence that was opened. The
   * dialog shows that date, and changes can apply to it alone.
   */
  occurrence?: string;
  start?: EventStart;
  /** Opens a linked document in Documents. */
  onOpenDocument?: (documentId: string) => void;
  onClose: () => void;
}

/** One event: add it, change it or delete it. Mount it to open it. */
export function EventDialog({
  data,
  workspaceId,
  event,
  occurrence,
  start,
  onOpenDocument,
  onClose,
}: EventDialogProps) {
  const ids = {
    title: useId(),
    date: useId(),
    allDay: useId(),
    starts: useId(),
    ends: useId(),
    location: useId(),
    notes: useId(),
    purpose: useId(),
  };
  const create = useCreateEvent(data, workspaceId);
  const update = useUpdateEvent(data, workspaceId);
  const remove = useDeleteEvent(data, workspaceId);
  const firstMinute = event?.startMinute ?? start?.startMinute ?? 9 * 60;
  const [title, setTitle] = useState(event?.title ?? "");
  const shownDate = occurrence ?? event?.date ?? start?.date ?? "";
  const [date, setDate] = useState(shownDate);
  const [repeat, setRepeat] = useState<RepeatRule | null>(
    event?.repeat
      ? {
          frequency: event.repeat.frequency,
          interval: event.repeat.interval,
          weekdays: event.repeat.weekdays,
          until: event.repeat.until,
        }
      : null,
  );
  const series = event?.repeat ? event : undefined;
  // A block is time set aside for a task or an exam: "task:<id>" or
  // "exam:<id>", or "" for an event of its own.
  const [purpose, setPurpose] = useState(
    event?.taskId
      ? `task:${event.taskId}`
      : event?.examId
        ? `exam:${event.examId}`
        : "",
  );
  const tasks = useTasks(data, workspaceId);
  const exams = useExams(data, workspaceId);
  const today = toLocalDate(new Date());
  const taskChoices = (tasks.data ?? []).filter(
    (task) =>
      (task.parentId === null && task.status !== "done") ||
      task.id === event?.taskId,
  );
  const examChoices = (exams.data ?? []).filter(
    (exam) => exam.date >= today || exam.id === event?.examId,
  );
  const [reminderDefault] = useReminderDefault("event");
  const [reminder, setReminder] = useState<number | null>(
    event ? (event.reminder ?? null) : reminderDefault,
  );
  // A change to a repeating event waits here until it is said whether it
  // is for this occurrence or all of them.
  const [asking, setAsking] = useState<
    { action: "save"; draft: CalendarEventDraft } | { action: "delete" }
  >();
  const [allDay, setAllDay] = useState(
    event !== undefined && event.startMinute === null,
  );
  const [starts, setStarts] = useState(minutesToTime(firstMinute));
  const [ends, setEnds] = useState(
    minutesToTime(event?.endMinute ?? Math.min(firstMinute + 60, 1440 - 1)),
  );
  const [location, setLocation] = useState(event?.location ?? "");
  const [notes, setNotes] = useState(event?.notes ?? "");
  const [color, setColor] = useState<TimetableColor>(event?.color ?? "blue");
  const [error, setError] = useState<string>();

  const [working, setWorking] = useState(false);
  const pending =
    working || create.isPending || update.isPending || remove.isPending;
  const message =
    error ?? (create.error ?? update.error ?? remove.error)?.message;

  function handleSubmit(submitted: FormEvent) {
    submitted.preventDefault();
    const result = validateEvent({
      title,
      date,
      startMinute: allDay ? null : timeToMinutes(starts),
      endMinute: allDay ? null : timeToMinutes(ends),
      location,
      notes,
      color,
      repeat: repeat
        ? { ...repeat, skipped: event?.repeat?.skipped ?? [] }
        : null,
      reminder,
      taskId: purpose.startsWith("task:") ? purpose.slice(5) : null,
      examId: purpose.startsWith("exam:") ? purpose.slice(5) : null,
    });
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setError(undefined);
    if (series) {
      setAsking({ action: "save", draft: result.value });
    } else if (event) {
      update.mutate({ id: event.id, ...result.value }, { onSuccess: onClose });
    } else {
      create.mutate(
        { id: crypto.randomUUID(), ...result.value },
        { onSuccess: onClose },
      );
    }
  }

  /** Runs a change to a repeating event, for one occurrence or all. */
  async function apply(scope: "this" | "all") {
    if (!series || !asking) return;
    const when = shownDate;
    const skipOccurrence = {
      ...series,
      repeat: series.repeat
        ? { ...series.repeat, skipped: [...series.repeat.skipped, when] }
        : null,
    };
    setWorking(true);
    try {
      if (asking.action === "delete") {
        if (scope === "all") await remove.mutateAsync(series.id);
        else await update.mutateAsync(skipOccurrence);
      } else if (scope === "this") {
        // The occurrence leaves the series and becomes an event of its own.
        await update.mutateAsync(skipOccurrence);
        await create.mutateAsync({
          id: crypto.randomUUID(),
          ...asking.draft,
          repeat: null,
        });
      } else {
        // Moving the date moves the whole series by as many days.
        const moved = daysBetween(when, asking.draft.date);
        const result = validateEvent({
          ...asking.draft,
          date: addDays(series.date, moved),
        });
        if (!result.ok) {
          setError(result.message);
          setAsking(undefined);
          return;
        }
        await update.mutateAsync({ id: series.id, ...result.value });
      }
      onClose();
    } catch {
      // The mutation's own error is shown.
      setAsking(undefined);
    } finally {
      setWorking(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={handleSubmit} noValidate className="grid gap-4">
          <DialogHeader>
            <DialogTitle>{event ? "Event" : "Add event"}</DialogTitle>
          </DialogHeader>

          <div className="grid gap-1.5">
            <Label htmlFor={ids.title}>Title</Label>
            <Input
              id={ids.title}
              value={title}
              maxLength={EVENT_TITLE_MAX_LENGTH}
              placeholder="Study session"
              onChange={(changed) => setTitle(changed.target.value)}
            />
          </div>

          <div className="grid grid-cols-2 items-end gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor={ids.date}>Date</Label>
              <Input
                id={ids.date}
                type="date"
                value={date}
                onChange={(changed) => setDate(changed.target.value)}
              />
            </div>
            <div className="flex h-8 items-center gap-2">
              <input
                id={ids.allDay}
                type="checkbox"
                checked={allDay}
                onChange={(changed) => setAllDay(changed.target.checked)}
                className="atlas-check"
              />
              <Label htmlFor={ids.allDay}>All day</Label>
            </div>
          </div>

          {!allDay && (
            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-1.5">
                <Label htmlFor={ids.starts}>Starts</Label>
                <Input
                  id={ids.starts}
                  type="time"
                  value={starts}
                  onChange={(changed) => setStarts(changed.target.value)}
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor={ids.ends}>Ends</Label>
                <Input
                  id={ids.ends}
                  type="time"
                  value={ends}
                  onChange={(changed) => setEnds(changed.target.value)}
                />
              </div>
            </div>
          )}

          <div className="grid gap-1.5">
            <Label htmlFor={ids.location}>Location (optional)</Label>
            <Input
              id={ids.location}
              value={location}
              maxLength={EVENT_LOCATION_MAX_LENGTH}
              onChange={(changed) => setLocation(changed.target.value)}
            />
          </div>

          <fieldset className="grid gap-1.5">
            <legend className="text-sm font-medium">Colour</legend>
            <div className="mt-1.5 flex gap-2">
              {TIMETABLE_COLORS.map((option) => (
                <input
                  key={option}
                  type="radio"
                  name="event-color"
                  value={option}
                  checked={color === option}
                  aria-label={ENTRY_COLORS[option].name}
                  onChange={() => setColor(option)}
                  className={cn(
                    "size-6 appearance-none rounded-full outline-none ring-offset-2 ring-offset-popover checked:ring-2 checked:ring-foreground focus-visible:ring-2 focus-visible:ring-ring",
                    ENTRY_COLORS[option].swatch,
                  )}
                />
              ))}
            </div>
          </fieldset>

          <RepeatFields
            value={repeat}
            start={series ? series.date : date}
            onChange={setRepeat}
          />

          <ReminderField value={reminder} onChange={setReminder} />

          {(taskChoices.length > 0 || examChoices.length > 0) && (
            <div className="grid gap-1.5">
              <Label htmlFor={ids.purpose}>For (optional)</Label>
              <NativeSelect
                id={ids.purpose}
                value={purpose}
                onChange={(changed) => setPurpose(changed.target.value)}
              >
                <option value="">Nothing in particular</option>
                {taskChoices.length > 0 && (
                  <optgroup label="Tasks">
                    {taskChoices.map((task) => (
                      <option key={task.id} value={`task:${task.id}`}>
                        {task.title}
                      </option>
                    ))}
                  </optgroup>
                )}
                {examChoices.length > 0 && (
                  <optgroup label="Exams">
                    {examChoices.map((exam) => (
                      <option key={exam.id} value={`exam:${exam.id}`}>
                        {exam.subject}
                      </option>
                    ))}
                  </optgroup>
                )}
              </NativeSelect>
            </div>
          )}

          <div className="grid gap-1.5">
            <Label htmlFor={ids.notes}>Notes (optional)</Label>
            <Textarea
              id={ids.notes}
              value={notes}
              maxLength={EVENT_NOTES_MAX_LENGTH}
              onChange={(changed) => setNotes(changed.target.value)}
            />
          </div>

          {event && (
            <LinkedDocuments
              data={data}
              workspaceId={workspaceId}
              kind="event"
              targetId={event.id}
              onOpenDocument={onOpenDocument}
            />
          )}

          {message && (
            <p role="alert" className="text-sm text-destructive">
              {message}
            </p>
          )}

          {asking ? (
            <fieldset className="grid gap-3 rounded-lg bg-foreground/4 p-3">
              <legend className="sr-only">Which events</legend>
              <p className="text-sm">
                {asking.action === "delete"
                  ? "This event repeats. Delete only this one, or every event in the series?"
                  : "This event repeats. Change only this one, or every event in the series?"}
              </p>
              <div className="flex flex-wrap justify-end gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  disabled={pending}
                  onClick={() => setAsking(undefined)}
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={pending}
                  onClick={() => void apply("this")}
                >
                  This event
                </Button>
                <Button
                  type="button"
                  variant={
                    asking.action === "delete" ? "destructive" : "default"
                  }
                  disabled={pending}
                  onClick={() => void apply("all")}
                >
                  All events
                </Button>
              </div>
            </fieldset>
          ) : (
            <DialogFooter>
              {event && (
                <Button
                  type="button"
                  variant="destructive"
                  className="sm:mr-auto"
                  disabled={pending}
                  onClick={() =>
                    series
                      ? setAsking({ action: "delete" })
                      : remove.mutate(event.id, { onSuccess: onClose })
                  }
                >
                  Delete event
                </Button>
              )}
              <Button type="button" variant="ghost" onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" disabled={pending}>
                {event ? "Save" : "Add event"}
              </Button>
            </DialogFooter>
          )}
        </form>
      </DialogContent>
    </Dialog>
  );
}
