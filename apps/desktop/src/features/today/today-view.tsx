import {
  type AssistantStatus,
  type AtlasData,
  addDays,
  checksByHabit,
  DISPLAY_LOCALE,
  daysBetween,
  describeCountdown,
  describeDueDate,
  describeMinutes,
  describeNextUp,
  EMPTY_TASK_DRAFT,
  eventOccursOn,
  greeting,
  habitDueOn,
  habitStreak,
  minutesOfDay,
  minutesToTime,
  occurrenceOn,
  projectProgress,
  scheduleDays,
  splitExams,
  TASK_TITLE_MAX_LENGTH,
  type Task,
  tasksDueSoon,
  todaysEntries,
  toLocalDate,
  upcomingEvents,
  useAllTimetableEntries,
  useCalendarFeeds,
  useCreateDocument,
  useCreateTask,
  useDocuments,
  useEvents,
  useExams,
  useHabitChecks,
  useHabits,
  useProjects,
  useSetHabitCheck,
  useTasks,
  useTimetables,
  useUpdateTask,
  validateTask,
  weekDates,
  weekOverview,
} from "@atlas/core";
import {
  CalendarClock,
  CalendarDays,
  ChartNoAxesColumn,
  CircleCheck,
  FileText,
  GraduationCap,
  Layers,
  type LucideIcon,
  Moon,
  Plus,
  Repeat,
  Sparkles,
  Sunrise,
} from "lucide-react";
import { type FormEvent, type ReactNode, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { AtlasSphere } from "@/features/assistant/atlas-sphere";
import { TaskRow } from "@/features/tasks/task-row";
import { ENTRY_COLORS } from "@/features/timetable/entry-colors";
import { useNow } from "@/lib/use-now";
import { cn } from "@/lib/utils";
import { DayRing } from "./day-ring";
import { WeekStrip } from "./week-strip";

const weekdayFormat = new Intl.DateTimeFormat(DISPLAY_LOCALE, {
  weekday: "long",
});
const dateFormat = new Intl.DateTimeFormat(DISPLAY_LOCALE, {
  day: "numeric",
  month: "long",
});
const shortWeekday = new Intl.DateTimeFormat(DISPLAY_LOCALE, {
  weekday: "short",
});

interface TodayViewProps {
  data: AtlasData;
  workspaceId: string;
  /** What the assistant is doing, which its sphere shows. */
  assistantStatus?: AssistantStatus;
  /** Opens Atlas, growing from where the sphere is. */
  onOpenAssistant: (from: DOMRect) => void;
  /** True while Atlas is open: the sphere has grown out of its place. */
  sphereAway?: boolean;
  /** Jumps to the page where the full list lives. */
  onOpen: (page: "tasks" | "schedule" | "documents") => void;
  onOpenDocument: (documentId: string) => void;
  /** Jumps to the exams area of Tasks & Exams. */
  onOpenExams: () => void;
  /** Jumps to the weekly timetable inside Schedule. */
  onOpenTimetable: () => void;
  /** Opens Atlas with a request; left out where there is no assistant. */
  onAskAtlas?: (request: string) => void;
  /** Jumps to the habits area of Tasks & Exams. */
  onOpenHabits: () => void;
}

/** Until 15:00 the briefing looks ahead; after it, back over the day. */
const EVENING_FROM = 15 * 60;

/**
 * Home: what is happening today and this week, with the assistant's sphere.
 * Three columns: what to do, how the week is going, and what is coming.
 */
export function TodayView({
  data,
  workspaceId,
  assistantStatus = "idle",
  onOpenAssistant,
  sphereAway = false,
  onOpen,
  onOpenDocument,
  onOpenExams,
  onOpenTimetable,
  onAskAtlas,
  onOpenHabits,
}: TodayViewProps) {
  const now = useNow(5_000);
  const today = toLocalDate(now);
  const timetables = useTimetables(data, workspaceId);
  const allEntries = useAllTimetableEntries(data, timetables.data ?? []);
  const tasks = useTasks(data, workspaceId);
  const documents = useDocuments(data, workspaceId);
  const update = useUpdateTask(data, workspaceId);
  const projects = useProjects(data, workspaceId);
  const exams = useExams(data, workspaceId);
  const events = useEvents(data, workspaceId);
  const calendars = useCalendarFeeds(data, workspaceId);
  const habits = useHabits(data, workspaceId);
  const habitChecks = useHabitChecks(
    data,
    workspaceId,
    addDays(toLocalDate(now), -400),
    toLocalDate(now),
  );
  const setHabitCheck = useSetHabitCheck(data, workspaceId);
  const createTask = useCreateTask(data, workspaceId);
  const createDocument = useCreateDocument(data, workspaceId);
  const taskField = useRef<HTMLInputElement>(null);
  const [newTitle, setNewTitle] = useState("");
  // What quick capture last did or refused, said back to the user.
  const [captured, setCaptured] = useState<string>();
  const [captureError, setCaptureError] = useState<string>();

  const allTasks = tasks.data ?? [];
  const doneByHabit = checksByHabit(habitChecks.data ?? []);
  const habitsToday = (habits.data ?? [])
    .filter((habit) => habitDueOn(habit, today))
    .map((habit) => {
      const dates = doneByHabit.get(habit.id) ?? new Set<string>();
      return {
        habit,
        done: dates.has(today),
        streak: habitStreak(habit, dates, today),
      };
    });
  const evening = minutesOfDay(now) >= EVENING_FROM;
  const entries = todaysEntries(timetables.data ?? [], allEntries.entries, now);
  const soon = tasksDueSoon(allTasks, today);
  const todayTasks = [...soon.overdue, ...soon.today];
  const doneToday = allTasks.filter(
    (task) =>
      task.parentId === null &&
      task.status === "done" &&
      task.dueDate === today,
  ).length;
  const week = weekOverview(
    timetables.data ?? [],
    allEntries.entries,
    allTasks,
    now,
  );
  const stats = weekStats(
    weekDates(today),
    {
      timetables: timetables.data ?? [],
      entries: allEntries.entries,
      events: events.data ?? [],
      exams: exams.data ?? [],
      tasks: allTasks,
      calendars: calendars.data ?? [],
    },
    today,
  );
  const hasNoTimetable = timetables.isSuccess && timetables.data.length === 0;
  const upcomingExams = splitExams(exams.data ?? [], today).upcoming;
  const nextEvents = upcomingEvents(events.data ?? [], today).slice(0, 4);
  const eventsToday = [
    ...(events.data ?? [])
      .filter((event) => eventOccursOn(event, today))
      .map((event) => occurrenceOn(event, today)),
    // Outside calendars, as they were last read, in their own colour.
    ...(calendars.data ?? []).flatMap((calendar) =>
      calendar.events
        .filter((each) => each.date === today)
        .map((each) => ({
          ...each,
          id: `${calendar.id}:${each.id}`,
          color: calendar.color,
        })),
    ),
  ];
  const recentDocuments = documents.data?.slice(0, 4) ?? [];
  const activeProjects = projectProgress(projects.data ?? [], allTasks).slice(
    0,
    4,
  );
  const error =
    timetables.error ??
    allEntries.error ??
    tasks.error ??
    documents.error ??
    projects.error ??
    exams.error ??
    events.error ??
    update.error ??
    createTask.error ??
    createDocument.error ??
    habits.error ??
    setHabitCheck.error;

  // Today's classes and timed events in one line of time.
  const schedule = [
    ...entries.map(({ entry, status }) => ({
      id: entry.id,
      title: entry.title,
      start: entry.startMinute,
      end: entry.endMinute,
      place: entry.location,
      colour: entry.color,
      now: status === "now",
      past: status === "past",
    })),
    ...eventsToday.map((event) => {
      const minute = minutesOfDay(now);
      return {
        id: event.id,
        title: event.title,
        start: event.startMinute,
        end: event.endMinute,
        place: event.location,
        colour: event.color,
        now:
          event.startMinute !== null &&
          event.endMinute !== null &&
          minute >= event.startMinute &&
          minute < event.endMinute,
        past: event.endMinute !== null && minute >= event.endMinute,
      };
    }),
  ].sort((a, b) => (a.start ?? -1) - (b.start ?? -1));

  function handleCapture(event: FormEvent) {
    event.preventDefault();
    const result = validateTask({ ...EMPTY_TASK_DRAFT, title: newTitle });
    setCaptured(undefined);
    if (!result.ok) {
      setCaptureError(result.message);
      return;
    }
    setCaptureError(undefined);
    createTask.mutate(
      { id: crypto.randomUUID(), ...result.value },
      {
        onSuccess: (created) => {
          setNewTitle("");
          setCaptured(`Added “${created.title}” to your tasks.`);
        },
      },
    );
  }

  function row(task: Task, overdue = false) {
    return (
      <TaskRow
        key={task.id}
        task={task}
        today={today}
        overdue={overdue}
        onToggle={() =>
          update.mutate({
            id: task.id,
            status: task.status === "done" ? "todo" : "done",
          })
        }
      />
    );
  }

  return (
    <section className="mx-auto w-full max-w-6xl px-10 pt-12 pb-14">
      <header className="flex items-center justify-between gap-8">
        <div className="min-w-0">
          <p className="text-sm text-muted-foreground">{greeting(now)}</p>
          <h1 className="mt-1 font-heading text-[2.6rem] leading-[1.05] tracking-tight">
            {weekdayFormat.format(now)}, {dateFormat.format(now)}
          </h1>
          <p className="mt-2 font-heading text-xl text-muted-foreground tabular-nums">
            <span className="sr-only">The time is </span>
            {minutesToTime(minutesOfDay(now))}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-5">
          {onAskAtlas && (
            <Button
              size="sm"
              onClick={() => {
                const day = `${weekdayFormat.format(now)}, ${dateFormat.format(now)}`;
                onAskAtlas(
                  evening
                    ? `Give me my evening review for today, ${day}.`
                    : `Give me my briefing for today, ${day}.`,
                );
              }}
            >
              {evening ? (
                <Moon data-icon="inline-start" />
              ) : (
                <Sunrise data-icon="inline-start" />
              )}
              {evening ? "Evening review" : "Today's briefing"}
            </Button>
          )}
          <div className="hidden gap-2 md:flex">
            <Button
              variant="outline"
              size="sm"
              onClick={() => taskField.current?.focus()}
            >
              <Plus data-icon="inline-start" />
              New task
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={createDocument.isPending}
              onClick={() =>
                createDocument.mutate(crypto.randomUUID(), {
                  onSuccess: (created) => onOpenDocument(created.id),
                })
              }
            >
              <FileText data-icon="inline-start" />
              New document
            </Button>
          </div>
          <button
            type="button"
            aria-label="Open the ATLAS assistant"
            onClick={(event) =>
              onOpenAssistant(event.currentTarget.getBoundingClientRect())
            }
            className="group relative rounded-full outline-none transition-transform duration-300 ease-atlas hover:scale-[1.04] focus-visible:ring-3 focus-visible:ring-ring/50 active:scale-[0.97] motion-reduce:transition-none"
          >
            <AtlasSphere
              status={assistantStatus}
              size={104}
              // It leaves at once, since the same sphere is growing out of
              // this spot; it comes back when Atlas has closed into it.
              className={cn(sphereAway && "invisible")}
            />
            <span
              aria-hidden="true"
              className="absolute right-1 bottom-1 grid size-6 place-items-center rounded-full bg-card text-signal opacity-0 shadow-card ring-1 ring-border transition-opacity duration-200 group-hover:opacity-100 group-focus-visible:opacity-100"
            >
              <Sparkles className="size-3.5" strokeWidth={2} />
            </span>
          </button>
        </div>
      </header>

      {error && (
        <p role="alert" className="mt-6 text-sm text-destructive">
          {error.message}
        </p>
      )}

      <div className="mt-9 grid items-start gap-5 lg:grid-cols-3">
        {/* What to do. */}
        <div className="grid min-w-0 gap-5">
          <Card
            title="Today"
            icon={CircleCheck}
            aside={
              <span className="text-xs text-muted-foreground tabular-nums">
                {doneToday}/{doneToday + soon.today.length}
              </span>
            }
          >
            <section aria-label="Quick capture">
              <form
                onSubmit={handleCapture}
                noValidate
                className="flex items-center gap-2 rounded-lg bg-surface px-2.5"
              >
                <Plus
                  aria-hidden="true"
                  className="size-4 shrink-0 text-muted-foreground"
                />
                <input
                  ref={taskField}
                  aria-label="New task"
                  value={newTitle}
                  maxLength={TASK_TITLE_MAX_LENGTH}
                  placeholder="Add a task"
                  onChange={(event) => setNewTitle(event.target.value)}
                  className="h-8 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
                />
                <Button
                  type="submit"
                  variant="ghost"
                  size="xs"
                  disabled={createTask.isPending || !newTitle.trim()}
                >
                  Add task
                </Button>
              </form>
              {captureError ? (
                <p role="alert" className="mt-1.5 text-xs text-destructive">
                  {captureError}
                </p>
              ) : (
                captured && (
                  <p
                    role="status"
                    className="mt-1.5 text-xs text-muted-foreground"
                  >
                    {captured}
                  </p>
                )
              )}
            </section>
            {tasks.isSuccess && todayTasks.length === 0 ? (
              <Empty>Nothing due today.</Empty>
            ) : (
              <ul aria-label="Due today" className="mt-1">
                {soon.overdue.map((task) => row(task, true))}
                {soon.today.map((task) => row(task))}
              </ul>
            )}
          </Card>

          <Card
            title="Habits"
            icon={Repeat}
            aside={
              habitsToday.length > 0 && (
                <span className="text-xs text-muted-foreground tabular-nums">
                  {habitsToday.filter(({ done }) => done).length}/
                  {habitsToday.length}
                </span>
              )
            }
            action={<CardLink onClick={onOpenHabits}>All</CardLink>}
          >
            {habits.isSuccess && habitsToday.length === 0 && (
              <Empty>
                {habits.data.length === 0
                  ? "No habits yet."
                  : "No habits for today."}
              </Empty>
            )}
            {habitsToday.length > 0 && (
              <ul aria-label="Today's habits" className="grid gap-1">
                {habitsToday.map(({ habit, done, streak }) => (
                  <li
                    key={habit.id}
                    className="flex items-center gap-3 py-1 text-sm"
                  >
                    <input
                      type="checkbox"
                      checked={done}
                      aria-label={`Mark ${habit.name} as ${done ? "not done" : "done"} today`}
                      onChange={() =>
                        setHabitCheck.mutate({
                          habitId: habit.id,
                          date: today,
                          done: !done,
                        })
                      }
                      className="atlas-check"
                    />
                    <span
                      className={cn(
                        "min-w-0 flex-1 truncate",
                        done && "text-muted-foreground",
                      )}
                    >
                      {habit.name}
                    </span>
                    {streak > 0 && (
                      <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                        {streak} {streak === 1 ? "day" : "days"}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card
            title="Upcoming"
            icon={CalendarClock}
            action={<CardLink onClick={() => onOpen("tasks")}>All</CardLink>}
          >
            {tasks.isSuccess && soon.thisWeek.length === 0 ? (
              <Empty>Nothing else due this week.</Empty>
            ) : (
              <ul aria-label="Due this week" className="grid gap-2.5">
                {soon.thisWeek.map((task) => (
                  <DatedRow
                    key={task.id}
                    date={task.dueDate ?? today}
                    title={task.title}
                    detail={task.dueTime ?? undefined}
                  />
                ))}
              </ul>
            )}
          </Card>

          <Card
            title="Documents"
            icon={FileText}
            action={
              <CardLink onClick={() => onOpen("documents")}>All</CardLink>
            }
          >
            {documents.isSuccess && recentDocuments.length === 0 ? (
              <Empty>No documents yet.</Empty>
            ) : (
              <ul aria-label="Recent documents" className="-mx-2 grid">
                {recentDocuments.map((document) => (
                  <li key={document.id}>
                    <button
                      type="button"
                      onClick={() => onOpenDocument(document.id)}
                      className={cn(
                        "flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left text-sm outline-none transition-colors hover:bg-foreground/5 focus-visible:ring-3 focus-visible:ring-ring/50",
                        !document.title && "text-muted-foreground",
                      )}
                    >
                      <FileText
                        aria-hidden="true"
                        strokeWidth={1.75}
                        className="size-3.5 shrink-0 text-muted-foreground"
                      />
                      <span className="min-w-0 flex-1 truncate">
                        {document.title || "Untitled"}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        {/* How the week is going. */}
        <div className="grid min-w-0 gap-5">
          <Card title="This week" icon={CalendarDays}>
            <WeekStrip days={week} />
          </Card>

          <Card title="At a glance" icon={ChartNoAxesColumn}>
            <div className="flex items-center gap-6">
              <DayRing
                fraction={stats.fraction}
                hasEntries={stats.dueThisWeek > 0}
                label="of this week's tasks"
              />
              <dl className="grid flex-1 gap-2.5 text-sm">
                <Stat
                  label="Tasks done"
                  value={`${stats.done}/${stats.dueThisWeek}`}
                />
                <Stat
                  label="Overdue"
                  value={String(soon.overdue.length)}
                  alarming={soon.overdue.length > 0}
                />
                <Stat
                  label="Classes"
                  value={
                    stats.classMinutes > 0
                      ? describeMinutes(stats.classMinutes)
                      : "0"
                  }
                />
                <Stat label="Events" value={String(stats.events)} />
              </dl>
            </div>
          </Card>

          <Card
            title="Projects"
            icon={Layers}
            action={<CardLink onClick={() => onOpen("tasks")}>All</CardLink>}
          >
            {projects.isSuccess && activeProjects.length === 0 ? (
              <Empty>No projects yet.</Empty>
            ) : (
              <ul aria-label="Projects" className="grid gap-3.5">
                {activeProjects.map(({ project, done, total }) => (
                  <li key={project.id} className="text-sm">
                    <div className="flex items-baseline gap-2">
                      <span
                        aria-hidden="true"
                        className={cn(
                          "size-2 shrink-0 rounded-full",
                          ENTRY_COLORS[project.color].swatch,
                        )}
                      />
                      <span className="min-w-0 flex-1 truncate">
                        {project.name}
                      </span>
                      <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                        {total === 0 ? "No tasks" : `${done} of ${total} done`}
                      </span>
                    </div>
                    <div
                      aria-hidden="true"
                      className="mt-2 h-1 overflow-hidden rounded-full bg-foreground/8"
                    >
                      <div
                        className="h-full rounded-full bg-primary transition-[width] duration-500 ease-atlas motion-reduce:transition-none"
                        style={{
                          width: `${total === 0 ? 0 : (done / total) * 100}%`,
                        }}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        {/* What is coming. */}
        <div className="grid min-w-0 gap-5">
          <Card
            title="Exams"
            icon={GraduationCap}
            action={<CardLink onClick={onOpenExams}>All</CardLink>}
          >
            {exams.isSuccess && upcomingExams.length === 0 ? (
              <Empty>No exams coming up.</Empty>
            ) : (
              <ul aria-label="Upcoming exams" className="grid gap-2.5">
                {upcomingExams.slice(0, 3).map((exam) => {
                  const days = daysBetween(today, exam.date);
                  return (
                    <DatedRow
                      key={exam.id}
                      date={exam.date}
                      title={exam.subject}
                      detail={exam.time ?? undefined}
                      aside={
                        <span
                          className={cn(
                            "shrink-0 text-xs tabular-nums",
                            days <= 3
                              ? "font-medium text-signal"
                              : "text-muted-foreground",
                          )}
                        >
                          {describeCountdown(exam.date, today)}
                        </span>
                      }
                    />
                  );
                })}
              </ul>
            )}
          </Card>

          <Card
            title="Schedule"
            icon={CalendarDays}
            action={
              <CardLink onClick={() => onOpen("schedule")}>Today</CardLink>
            }
          >
            {hasNoTimetable && schedule.length === 0 ? (
              <div className="grid justify-items-start gap-3">
                <Empty>You have no timetable yet.</Empty>
                <Button variant="outline" size="sm" onClick={onOpenTimetable}>
                  Set up a timetable
                </Button>
              </div>
            ) : (
              <>
                <p className="mb-3 text-sm text-muted-foreground">
                  {describeNextUp(entries, now)}
                </p>
                {schedule.length > 0 && (
                  <ul aria-label="Today's schedule" className="grid gap-2">
                    {schedule.map((item) => (
                      <li
                        key={item.id}
                        className={cn(
                          "flex items-center gap-3 text-sm",
                          item.past && "text-muted-foreground",
                        )}
                      >
                        <span className="w-11 shrink-0 text-xs text-muted-foreground tabular-nums">
                          {item.start === null
                            ? "All day"
                            : minutesToTime(item.start)}
                        </span>
                        <span
                          aria-hidden="true"
                          className={cn(
                            "h-7 w-[3px] shrink-0 rounded-full",
                            item.now
                              ? "bg-signal"
                              : ENTRY_COLORS[item.colour].swatch,
                          )}
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate">{item.title}</span>
                          {item.place && (
                            <span className="block truncate text-xs text-muted-foreground">
                              {item.place}
                            </span>
                          )}
                        </span>
                        {item.now && (
                          <span className="shrink-0 text-xs font-medium text-signal">
                            Now
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}
          </Card>

          <Card
            title="Events"
            icon={CalendarClock}
            action={<CardLink onClick={() => onOpen("schedule")}>All</CardLink>}
          >
            {events.isSuccess && nextEvents.length === 0 ? (
              <Empty>No events coming up.</Empty>
            ) : (
              <ul aria-label="Upcoming events" className="grid gap-2.5">
                {nextEvents.map((event) => (
                  <DatedRow
                    key={`${event.id}-${event.date}`}
                    date={event.date}
                    title={event.title}
                    detail={
                      event.startMinute === null
                        ? describeDueDate(event.date, today)
                        : `${describeDueDate(event.date, today)} at ${minutesToTime(event.startMinute)}`
                    }
                  />
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </section>
  );
}

/** How this week is going, from what is scheduled and due in it. */
function weekStats(
  dates: string[],
  sources: Parameters<typeof scheduleDays>[1],
  today: string,
) {
  const first = dates[0] ?? today;
  const last = dates[6] ?? today;
  const due = sources.tasks.filter(
    (task) =>
      task.parentId === null &&
      task.dueDate !== null &&
      task.dueDate >= first &&
      task.dueDate <= last,
  );
  const done = due.filter((task) => task.status === "done").length;
  const days = scheduleDays(dates, sources, today);
  const classMinutes = days
    .flatMap((day) => day.timed)
    .filter((item) => item.kind === "entry")
    .reduce((sum, item) => sum + (item.endMinute - item.startMinute), 0);
  const events = days.reduce(
    (sum, day) =>
      sum +
      day.timed.filter((item) => item.kind === "event").length +
      day.allDay.filter((item) => item.kind === "event").length,
    0,
  );
  return {
    dueThisWeek: due.length,
    done,
    fraction: due.length === 0 ? 0 : done / due.length,
    classMinutes,
    events,
  };
}

/** One part of Home: a card with a heading, an icon and a quiet link. */
function Card({
  title,
  icon: Icon,
  action,
  aside,
  children,
}: {
  title: string;
  icon: LucideIcon;
  /** A link to the page with the full picture. */
  action?: ReactNode;
  /** A small figure beside the title. */
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section
      aria-label={title}
      className="rounded-xl border border-border bg-card p-5 shadow-card"
    >
      <div className="mb-3.5 flex min-h-6 items-center gap-2">
        <Icon
          aria-hidden="true"
          strokeWidth={1.75}
          className="size-4 shrink-0 text-muted-foreground"
        />
        <h2 className="text-sm font-medium">{title}</h2>
        <span className="ml-auto flex items-center gap-3">
          {aside}
          {action}
        </span>
      </div>
      {children}
    </section>
  );
}

function CardLink({
  onClick,
  children,
}: {
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="rounded-sm text-xs text-link outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      {children} →
    </button>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="text-sm text-muted-foreground">{children}</p>;
}

/** A dated line: a small calendar tile, the title, and a detail. */
function DatedRow({
  date,
  title,
  detail,
  aside,
}: {
  date: string;
  title: string;
  detail?: string;
  aside?: ReactNode;
}) {
  const day = new Date(`${date}T12:00:00`);
  return (
    <li className="flex items-center gap-3 text-sm">
      <span className="grid w-10 shrink-0 justify-items-center rounded-md bg-surface py-1 leading-none">
        <span className="text-[0.65rem] text-muted-foreground uppercase">
          {shortWeekday.format(day)}
        </span>
        <span className="mt-0.5 font-heading text-base tabular-nums">
          {day.getDate()}
        </span>
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate">{title}</span>
        {detail && (
          <span className="block truncate text-xs text-muted-foreground">
            {detail}
          </span>
        )}
      </span>
      {aside}
    </li>
  );
}

function Stat({
  label,
  value,
  alarming,
}: {
  label: string;
  value: string;
  alarming?: boolean;
}) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-muted-foreground">{label}</dt>
      <dd
        className={cn(
          "tabular-nums",
          alarming ? "font-medium text-signal" : "text-foreground",
        )}
      >
        {value}
      </dd>
    </div>
  );
}
