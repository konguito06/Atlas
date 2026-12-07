import {
  type AtlasData,
  addDays,
  describeMinutes,
  describeView,
  formatLocalDate,
  MOOD_LABELS,
  previousWeek,
  toLocalDate,
  useAllTimetableEntries,
  useEvents,
  useExams,
  useHabitChecks,
  useHabits,
  useJournal,
  useProjects,
  useTasks,
  useTimetables,
  weekDates,
  weekdayName,
  weekdayOf,
  weekReview,
} from "@atlas/core";
import { ChevronLeft, ChevronRight, Sparkles } from "lucide-react";
import { type ReactNode, useState } from "react";
import { Button } from "@/components/ui/button";
import { ENTRY_COLORS } from "@/features/timetable/entry-colors";
import { useNow } from "@/lib/use-now";
import { cn } from "@/lib/utils";

/**
 * Looking back: a week as it went, from Monday to today, next to the week
 * before. Time spent is the time blocks for tasks and exams.
 */
export function ReviewView({
  data,
  workspaceId,
  onAskAtlas,
}: {
  data: AtlasData;
  workspaceId: string;
  /** Opens Atlas with a request; left out where there is no assistant. */
  onAskAtlas?: (request: string) => void;
}) {
  const today = toLocalDate(useNow(60_000));
  // On a Monday the week has barely begun: the week just gone comes first.
  const [date, setDate] = useState(() =>
    weekdayOf(today) === 1 ? addDays(today, -7) : today,
  );
  const week = weekDates(date);
  const from = week[0] ?? date;
  const timetables = useTimetables(data, workspaceId);
  const entries = useAllTimetableEntries(data, timetables.data ?? []);
  const events = useEvents(data, workspaceId);
  const exams = useExams(data, workspaceId);
  const tasks = useTasks(data, workspaceId);
  const projects = useProjects(data, workspaceId);
  const habits = useHabits(data, workspaceId);
  const checks = useHabitChecks(
    data,
    workspaceId,
    addDays(from, -7),
    addDays(from, 6),
  );
  const journal = useJournal(data, workspaceId);
  const error =
    timetables.error ??
    entries.error ??
    events.error ??
    exams.error ??
    tasks.error ??
    projects.error ??
    habits.error ??
    checks.error ??
    journal.error;

  const sources = {
    timetables: timetables.data ?? [],
    entries: entries.entries,
    events: events.data ?? [],
    exams: exams.data ?? [],
    tasks: tasks.data ?? [],
    projects: projects.data ?? [],
    habits: habits.data ?? [],
    checks: checks.data ?? [],
    journal: journal.data ?? [],
  };
  const review = weekReview(sources, date, today);
  const before = weekReview(sources, previousWeek(date), today);
  const thisWeek = week.includes(today);
  const future = from > today;
  const most = Math.max(1, ...review.time.map((each) => each.minutes));

  return (
    <section className="mx-auto w-full max-w-5xl px-12 pt-8 pb-16">
      <div className="flex flex-wrap items-end gap-2">
        <div className="mr-auto">
          <h1 className="font-heading text-4xl tracking-tight">
            {thisWeek ? "This week" : describeView("week", date)}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {thisWeek
              ? `${describeView("week", date)} · so far`
              : "Looking back"}
          </p>
        </div>
        {onAskAtlas && !future && (
          <Button
            size="sm"
            className="mr-3"
            onClick={() =>
              onAskAtlas(
                `Give me my weekly review for the week of ${formatLocalDate(from, today)} (${from}).`,
              )
            }
          >
            <Sparkles data-icon="inline-start" />
            Review my week
          </Button>
        )}
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Previous week"
          onClick={() => setDate(addDays(from, -7))}
        >
          <ChevronLeft />
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={thisWeek}
          onClick={() => setDate(today)}
        >
          This week
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Next week"
          disabled={thisWeek || future}
          onClick={() => setDate(addDays(from, 7))}
        >
          <ChevronRight />
        </Button>
      </div>

      {error && (
        <p role="alert" className="mt-3 text-sm text-destructive">
          {error.message}
        </p>
      )}

      <dl
        aria-label="The week in figures"
        className="mt-8 grid grid-cols-2 gap-x-8 gap-y-5 border-y border-border py-6 sm:grid-cols-4"
      >
        <Figure
          label="In blocks"
          value={describeMinutes(review.blockMinutes)}
          was={describeMinutes(before.blockMinutes)}
        />
        <Figure
          label="Tasks finished"
          value={String(review.done.length)}
          was={String(before.done.length)}
        />
        <Figure
          label="Habits kept"
          value={
            review.habits.length === 0
              ? "–"
              : `${review.habits.reduce((sum, each) => sum + each.done, 0)} of ${review.habits.reduce((sum, each) => sum + each.due, 0)}`
          }
        />
        <Figure
          label="In classes"
          value={describeMinutes(review.classMinutes)}
        />
      </dl>

      <div className="mt-10 grid gap-x-12 gap-y-10 md:grid-cols-2">
        <Part title="Time by project or subject">
          {review.time.length === 0 ? (
            <Empty>
              No time blocks for tasks or exams this week. Block time in Plan to
              see where it goes.
            </Empty>
          ) : (
            <ul aria-label="Time by project or subject" className="grid gap-3">
              {review.time.map((each) => {
                const was =
                  before.time.find((other) => other.key === each.key)
                    ?.minutes ?? 0;
                return (
                  <li key={each.key} className="text-sm">
                    <div className="flex items-baseline gap-3">
                      <span className="min-w-0 flex-1 truncate font-medium">
                        {each.label}
                      </span>
                      <span className="tabular-nums">
                        {describeMinutes(each.minutes)}
                      </span>
                      <span className="w-28 text-right text-xs text-muted-foreground tabular-nums">
                        week before {describeMinutes(was)}
                      </span>
                    </div>
                    <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-foreground/8">
                      <div
                        className={cn(
                          "h-full rounded-full",
                          ENTRY_COLORS[each.color].swatch,
                        )}
                        style={{ width: `${(each.minutes / most) * 100}%` }}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Part>

        <Part title="How it felt">
          <ul aria-label="Moods" className="grid grid-cols-7 gap-1.5">
            {review.moods.map((each) => (
              <li
                key={each.date}
                className="grid justify-items-center gap-1.5 text-xs"
              >
                <span className="text-muted-foreground">
                  {weekdayName(weekdayOf(each.date), "short")}
                </span>
                <span
                  title={each.mood ? MOOD_LABELS[each.mood] : "No mood"}
                  className={cn(
                    "grid h-14 w-full place-items-end overflow-hidden rounded-md bg-foreground/6",
                  )}
                >
                  {each.mood && (
                    <span
                      className="w-full rounded-md bg-primary/70"
                      style={{ height: `${each.mood * 20}%` }}
                    />
                  )}
                </span>
                <span className="text-muted-foreground">
                  {each.mood ? MOOD_LABELS[each.mood] : "–"}
                </span>
              </li>
            ))}
          </ul>
          {review.averageMood === null && (
            <p className="mt-3 text-sm text-muted-foreground">
              Moods come from the journal, in Documents.
            </p>
          )}
        </Part>

        <Part title={`Finished · ${review.done.length}`}>
          {review.done.length === 0 ? (
            <Empty>Nothing finished yet.</Empty>
          ) : (
            <ul aria-label="Finished" className="grid gap-1.5 text-sm">
              {review.done.map((task) => (
                <li key={task.id} className="flex gap-3">
                  <span className="min-w-0 flex-1 truncate">{task.title}</span>
                  <span className="shrink-0 text-muted-foreground">
                    {task.completedAt &&
                      formatLocalDate(
                        toLocalDate(new Date(task.completedAt)),
                        today,
                      )}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Part>

        <Part title={`Left open · ${review.leftOpen.length}`}>
          {review.leftOpen.length === 0 ? (
            <Empty>Nothing due this week was left.</Empty>
          ) : (
            <ul aria-label="Left open" className="grid gap-1.5 text-sm">
              {review.leftOpen.map((task) => (
                <li key={task.id} className="flex gap-3">
                  <span className="min-w-0 flex-1 truncate">{task.title}</span>
                  <span className="shrink-0 text-signal">
                    Due {formatLocalDate(task.dueDate ?? today, today)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Part>

        {review.habits.length > 0 && (
          <Part title="Habits">
            <ul aria-label="Habits this week" className="grid gap-1.5 text-sm">
              {review.habits.map((each) => (
                <li key={each.habit.id} className="flex gap-3">
                  <span className="min-w-0 flex-1 truncate">
                    {each.habit.name}
                  </span>
                  <span className="shrink-0 text-muted-foreground tabular-nums">
                    {each.done} of {each.due} days
                  </span>
                </li>
              ))}
            </ul>
          </Part>
        )}
      </div>
    </section>
  );
}

function Figure({
  label,
  value,
  was,
}: {
  label: string;
  value: string;
  was?: string;
}) {
  return (
    <div>
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="mt-1 font-heading text-2xl tabular-nums">{value}</dd>
      {was !== undefined && (
        <dd className="text-xs text-muted-foreground tabular-nums">
          week before {was}
        </dd>
      )}
    </div>
  );
}

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <h2 className="font-heading text-xl">{title}</h2>
      <div className="mt-3 border-t border-border pt-3">{children}</div>
    </div>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="text-sm text-muted-foreground">{children}</p>;
}
