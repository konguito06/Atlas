import {
  type AtlasData,
  addDays,
  type CalendarEvent,
  daysBetween,
  describeCountdown,
  describeDueDate,
  describeMinutes,
  describeView,
  type Exam,
  firstFreeSlot,
  minutesOfDay,
  minutesToTime,
  scheduleDays,
  scheduleHours,
  splitExams,
  type Task,
  tasksDueSoon,
  toLocalDate,
  useAllTimetableEntries,
  useCalendarFeeds,
  useCreateEvent,
  useEvents,
  useExams,
  useProjects,
  useTasks,
  useTimetables,
  useUpdateTask,
} from "@atlas/core";
import {
  ChevronLeft,
  ChevronRight,
  GraduationCap,
  ListTodo,
  Sparkles,
} from "lucide-react";
import { type ReactNode, useState } from "react";
import { Button } from "@/components/ui/button";
import { useNow } from "@/lib/use-now";
import { cn } from "@/lib/utils";
import { EventDialog, type EventStart } from "./event-dialog";
import { TimeGrid } from "./time-grid";
import { useMoveEvent } from "./use-move-event";

/** How long a new block is, and the day's earliest start for one. */
const BLOCK_MINUTES = 60;
const DAY_START = 8 * 60;

/**
 * Today's plan: one day from the calendar as a timeline to work through,
 * with what still needs time beside it. A block is an event set aside for
 * a task or an exam (decision 0005); it is on the calendar like any other.
 */
export function PlanView({
  data,
  workspaceId,
  onOpenDocument,
  onAskAtlas,
}: {
  data: AtlasData;
  workspaceId: string;
  /** Opens a linked document in Documents. */
  onOpenDocument?: (documentId: string) => void;
  /** Opens Atlas with a request; left out where there is no assistant. */
  onAskAtlas?: (request: string) => void;
}) {
  const now = useNow();
  const today = toLocalDate(now);
  const [date, setDate] = useState(today);
  const [adding, setAdding] = useState<EventStart>();
  const [editing, setEditing] = useState<{ id: string; date: string }>();
  const [full, setFull] = useState<string>();

  const timetables = useTimetables(data, workspaceId);
  const allEntries = useAllTimetableEntries(data, timetables.data ?? []);
  const events = useEvents(data, workspaceId);
  const exams = useExams(data, workspaceId);
  const tasks = useTasks(data, workspaceId);
  const calendars = useCalendarFeeds(data, workspaceId);
  const projects = useProjects(data, workspaceId);
  const create = useCreateEvent(data, workspaceId);
  const updateTask = useUpdateTask(data, workspaceId);
  const moving = useMoveEvent(data, workspaceId);
  const error =
    timetables.error ??
    allEntries.error ??
    events.error ??
    exams.error ??
    tasks.error ??
    create.error ??
    updateTask.error ??
    moving.error;

  const sources = {
    timetables: timetables.data ?? [],
    entries: allEntries.entries,
    events: events.data ?? [],
    exams: exams.data ?? [],
    tasks: tasks.data ?? [],
    calendars: calendars.data ?? [],
  };
  const [day] = scheduleDays([date], sources, today);
  const blocks = (day?.timed ?? []).flatMap((item) =>
    item.kind === "event" && (item.event.taskId || item.event.examId)
      ? [item.event]
      : [],
  );
  const planned = (day?.timed ?? []).reduce(
    (sum, item) => sum + (item.endMinute - item.startMinute),
    0,
  );
  const soon = tasksDueSoon(tasks.data ?? [], date);
  const toPlan = [...soon.overdue, ...soon.today, ...soon.thisWeek];
  const examsSoon = splitExams(exams.data ?? [], date).upcoming.filter(
    (exam) => daysBetween(date, exam.date) <= 14,
  );
  const editingEvent = events.data?.find((event) => event.id === editing?.id);

  function blockFor(kind: "task" | "exam", id: string) {
    return blocks.find((event) =>
      kind === "task" ? event.taskId === id : event.examId === id,
    );
  }

  /** Sets an hour aside for a task or exam, in the day's first free hour. */
  function block(target: { task: Task } | { exam: Exam }) {
    if (!day) return;
    const fromNow =
      date === today ? Math.ceil((minutesOfDay(now) + 1) / 15) * 15 : DAY_START;
    const slot = firstFreeSlot(
      day,
      Math.max(DAY_START, fromNow),
      BLOCK_MINUTES,
    );
    if (!slot) {
      setFull(
        "There is no free hour left on this day. Drag a block to make room.",
      );
      return;
    }
    setFull(undefined);
    const project =
      "task" in target
        ? projects.data?.find((each) => each.id === target.task.projectId)
        : undefined;
    create.mutate({
      id: crypto.randomUUID(),
      title:
        "task" in target ? target.task.title : `Study: ${target.exam.subject}`,
      date,
      ...slot,
      location: "",
      notes: "",
      color: "task" in target ? (project?.color ?? "blue") : "violet",
      repeat: null,
      reminder: null,
      taskId: "task" in target ? target.task.id : null,
      examId: "exam" in target ? target.exam.id : null,
    });
  }

  const isToday = date === today;
  const heading = isToday ? "Today" : describeView("day", date);

  return (
    <section className="mx-auto w-full max-w-6xl px-12 pt-8 pb-16">
      <div className="flex flex-wrap items-end gap-3">
        <div className="mr-auto">
          <h1 className="font-heading text-4xl tracking-tight">{heading}</h1>
          <p className="mt-1.5 text-sm text-muted-foreground">
            {isToday && `${describeView("day", date)} · `}
            {planned > 0
              ? `${describeMinutes(planned)} scheduled`
              : "Nothing scheduled yet"}
            {blocks.length > 0 &&
              ` · ${blocks.length} ${blocks.length === 1 ? "block" : "blocks"}`}
          </p>
        </div>
        <div className="flex items-center gap-1">
          {onAskAtlas && (
            <Button
              size="sm"
              className="mr-3"
              onClick={() =>
                onAskAtlas(
                  isToday
                    ? `Plan my day: today, ${describeView("day", date)}.`
                    : `Plan my day for ${describeView("day", date)} (${date}).`,
                )
              }
            >
              <Sparkles data-icon="inline-start" />
              Plan my day
            </Button>
          )}
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Previous day"
            onClick={() => setDate(addDays(date, -1))}
          >
            <ChevronLeft />
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={isToday}
            onClick={() => setDate(today)}
          >
            Today
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Next day"
            onClick={() => setDate(addDays(date, 1))}
          >
            <ChevronRight />
          </Button>
        </div>
      </div>

      {(error || full) && (
        <p role="alert" className="mt-4 text-sm text-destructive">
          {full ?? error?.message}
        </p>
      )}

      <div className="mt-6 grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_19rem]">
        <div className="min-w-0">
          {day && (
            <TimeGrid
              days={[day]}
              hours={scheduleHours([day], timetables.data ?? [])}
              now={now}
              onAddAt={(target, hour) =>
                setAdding({ date: target, startMinute: hour * 60 })
              }
              onOpenEvent={(event) =>
                setEditing({ id: event.id, date: event.date })
              }
              onMoveEvent={(event, to) => void moving.move(event, to)}
            />
          )}
          <p className="mt-3 text-xs text-muted-foreground">
            Drag a block to move it, or its bottom edge to change how long it
            is. Click an hour to add something.
          </p>
        </div>

        <aside aria-label="To plan" className="grid gap-5">
          {blocks.some((event) => event.taskId) && (
            <Panel title="Planned tasks" icon={ListTodo}>
              <ul aria-label="Planned tasks" className="grid gap-2">
                {blocks
                  .filter((event) => event.taskId)
                  .map((event) => {
                    const task = tasks.data?.find(
                      (each) => each.id === event.taskId,
                    );
                    if (!task) return null;
                    const done = task.status === "done";
                    return (
                      <li
                        key={event.id}
                        className="flex items-center gap-2.5 text-sm"
                      >
                        <input
                          type="checkbox"
                          checked={done}
                          aria-label={`Mark ${task.title} as ${done ? "not done" : "done"}`}
                          onChange={() =>
                            updateTask.mutate({
                              id: task.id,
                              status: done ? "todo" : "done",
                            })
                          }
                          className="atlas-check"
                        />
                        <span
                          className={cn(
                            "min-w-0 flex-1 truncate",
                            done && "text-muted-foreground line-through",
                          )}
                        >
                          {task.title}
                        </span>
                        <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                          {minutesToTime(event.startMinute ?? 0)}
                        </span>
                      </li>
                    );
                  })}
              </ul>
            </Panel>
          )}

          <Panel title="Tasks to plan" icon={ListTodo}>
            {tasks.isSuccess && toPlan.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Nothing due this week.
              </p>
            ) : (
              <ul aria-label="Tasks to plan" className="grid gap-1">
                {toPlan.map((task) => (
                  <PlanRow
                    key={task.id}
                    title={task.title}
                    detail={
                      task.dueDate
                        ? `Due ${describeDueDate(task.dueDate, date).toLowerCase()}`
                        : undefined
                    }
                    alarming={task.dueDate !== null && task.dueDate < date}
                    planned={blockFor("task", task.id)}
                    disabled={create.isPending}
                    onBlock={() => block({ task })}
                    onOpenBlock={(event) =>
                      setEditing({ id: event.id, date: event.date })
                    }
                  />
                ))}
              </ul>
            )}
          </Panel>

          <Panel title="Exams to study for" icon={GraduationCap}>
            {exams.isSuccess && examsSoon.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No exams in the next two weeks.
              </p>
            ) : (
              <ul aria-label="Exams to study for" className="grid gap-1">
                {examsSoon.map((exam) => (
                  <PlanRow
                    key={exam.id}
                    title={exam.subject}
                    detail={describeCountdown(exam.date, date)}
                    alarming={daysBetween(date, exam.date) <= 3}
                    planned={blockFor("exam", exam.id)}
                    disabled={create.isPending}
                    onBlock={() => block({ exam })}
                    onOpenBlock={(event) =>
                      setEditing({ id: event.id, date: event.date })
                    }
                  />
                ))}
              </ul>
            )}
          </Panel>
        </aside>
      </div>

      {adding && (
        <EventDialog
          data={data}
          workspaceId={workspaceId}
          start={adding}
          onClose={() => setAdding(undefined)}
        />
      )}
      {editingEvent && editing && (
        <EventDialog
          key={`${editingEvent.id}-${editing.date}`}
          data={data}
          workspaceId={workspaceId}
          event={editingEvent}
          occurrence={editingEvent.repeat ? editing.date : undefined}
          onOpenDocument={onOpenDocument}
          onClose={() => setEditing(undefined)}
        />
      )}
    </section>
  );
}

function Panel({
  title,
  icon: Icon,
  children,
}: {
  title: string;
  icon: typeof ListTodo;
  children: ReactNode;
}) {
  return (
    <section
      aria-label={title}
      className="rounded-xl border border-border bg-card p-4 shadow-card"
    >
      <h2 className="mb-3 flex items-center gap-2 text-sm font-medium">
        <Icon
          aria-hidden="true"
          strokeWidth={1.75}
          className="size-4 text-muted-foreground"
        />
        {title}
      </h2>
      {children}
    </section>
  );
}

/** Something that needs time: what it is, and a way to set time aside. */
function PlanRow({
  title,
  detail,
  alarming,
  planned,
  disabled,
  onBlock,
  onOpenBlock,
}: {
  title: string;
  detail?: string;
  alarming?: boolean;
  /** The block already set aside for it on this day, if any. */
  planned?: CalendarEvent;
  disabled: boolean;
  onBlock: () => void;
  onOpenBlock: (event: CalendarEvent) => void;
}) {
  return (
    <li className="flex items-center gap-2 rounded-md py-1 text-sm">
      <span className="min-w-0 flex-1">
        <span className="block truncate">{title}</span>
        {detail && (
          <span
            className={cn(
              "block truncate text-xs",
              alarming ? "text-signal" : "text-muted-foreground",
            )}
          >
            {detail}
          </span>
        )}
      </span>
      {planned ? (
        <button
          type="button"
          onClick={() => onOpenBlock(planned)}
          className="shrink-0 rounded-md px-2 py-1 text-xs text-link tabular-nums outline-none hover:bg-foreground/6 focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          Planned {minutesToTime(planned.startMinute ?? 0)}
        </button>
      ) : (
        <Button
          variant="outline"
          size="xs"
          disabled={disabled}
          aria-label={`Block time for ${title}`}
          onClick={onBlock}
        >
          Block time
        </Button>
      )}
    </li>
  );
}
