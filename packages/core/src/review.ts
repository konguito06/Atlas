import { addDays, toLocalDate } from "./dates";
import type { Exam } from "./exams";
import {
  checksByHabit,
  type Habit,
  type HabitCheck,
  habitDueOn,
} from "./habits";
import type { JournalMood, JournalSummary } from "./journal";
import { type ScheduleSources, scheduleDays, weekDates } from "./schedule";
import type { Project, Task } from "./tasks";
import type { TimetableColor } from "./timetables";

// Looking back (roadmap step 11): a week as it went, worked out from what is
// stored. Time spent is the time blocks for tasks and exams (decision 0005)
// that fell in the week, up to today, grouped by project or subject.

/** Time spent on one project or subject. */
export interface TimeSpent {
  /** "project:<id>", "exam:<id>" or "none". */
  key: string;
  label: string;
  color: TimetableColor;
  minutes: number;
}

export interface WeekReview {
  /** Monday and Sunday of the week. */
  from: string;
  to: string;
  /** Top-level tasks finished in the week, most recent first. */
  done: Task[];
  /** Top-level tasks due in the week, up to today, still open. */
  leftOpen: Task[];
  /** Time in blocks, by project or subject, the most first. */
  time: TimeSpent[];
  blockMinutes: number;
  /** Time in timetable classes, up to today. */
  classMinutes: number;
  /** Each habit's days in the week, up to today, and how many were kept. */
  habits: Array<{ habit: Habit; done: number; due: number }>;
  /** Each day's mood from the journal, Monday first. */
  moods: Array<{ date: string; mood: JournalMood | null }>;
  /** The average of the moods given, or null with none. */
  averageMood: number | null;
}

export interface ReviewSources extends ScheduleSources {
  projects: Project[];
  habits: Habit[];
  checks: HabitCheck[];
  journal: JournalSummary[];
}

/** The week (Monday to Sunday) that holds `date`, as it went up to today. */
export function weekReview(
  sources: ReviewSources,
  date: string,
  today: string,
): WeekReview {
  const week = weekDates(date);
  const from = week[0] ?? date;
  const to = week[6] ?? date;
  const past = week.filter((day) => day <= today);
  const days = scheduleDays(past, sources, today);

  const time = new Map<string, TimeSpent>();
  let blockMinutes = 0;
  let classMinutes = 0;
  for (const day of days) {
    for (const item of day.timed) {
      const minutes = item.endMinute - item.startMinute;
      if (item.kind === "entry") {
        classMinutes += minutes;
        continue;
      }
      if (item.kind !== "event") continue;
      const { taskId, examId } = item.event;
      if (!taskId && !examId) continue;
      const group = groupOf(sources, taskId, examId);
      blockMinutes += minutes;
      const current = time.get(group.key) ?? { ...group, minutes: 0 };
      current.minutes += minutes;
      time.set(group.key, current);
    }
  }

  const finishedIn = (task: Task) =>
    task.completedAt !== null &&
    toLocalDate(new Date(task.completedAt)) >= from &&
    toLocalDate(new Date(task.completedAt)) <= to;
  const done = sources.tasks
    .filter(
      (task) =>
        task.parentId === null && task.status === "done" && finishedIn(task),
    )
    .sort((a, b) => (b.completedAt ?? "").localeCompare(a.completedAt ?? ""));
  const leftOpen = sources.tasks.filter(
    (task) =>
      task.parentId === null &&
      task.status !== "done" &&
      task.dueDate !== null &&
      task.dueDate >= from &&
      task.dueDate <= to &&
      task.dueDate <= today,
  );

  const byHabit = checksByHabit(sources.checks);
  const habits = sources.habits.map((habit) => {
    const start = toLocalDate(new Date(habit.createdAt));
    const dates = byHabit.get(habit.id) ?? new Set<string>();
    let due = 0;
    let kept = 0;
    for (const day of past) {
      if (day < start || !habitDueOn(habit, day)) continue;
      if (dates.has(day)) {
        kept++;
        due++;
      } else if (day !== today) {
        due++;
      }
    }
    return { habit, done: kept, due };
  });

  const moodOf = new Map(
    sources.journal.map((entry) => [entry.date, entry.mood]),
  );
  const moods = week.map((day) => ({
    date: day,
    mood: moodOf.get(day) ?? null,
  }));
  const given = moods.flatMap((each) => (each.mood ? [each.mood] : []));

  return {
    from,
    to,
    done,
    leftOpen,
    time: [...time.values()].sort((a, b) => b.minutes - a.minutes),
    blockMinutes,
    classMinutes,
    habits: habits.filter((each) => each.due > 0),
    moods,
    averageMood:
      given.length > 0
        ? given.reduce((sum, mood) => sum + mood, 0) / given.length
        : null,
  };
}

function groupOf(
  sources: { tasks: Task[]; projects: Project[]; exams: Exam[] },
  taskId: string | null | undefined,
  examId: string | null | undefined,
): Omit<TimeSpent, "minutes"> {
  if (examId) {
    const exam = sources.exams.find((each) => each.id === examId);
    if (exam) {
      return { key: `exam:${exam.id}`, label: exam.subject, color: "violet" };
    }
  }
  const task = sources.tasks.find((each) => each.id === taskId);
  const project = sources.projects.find((each) => each.id === task?.projectId);
  if (project) {
    return {
      key: `project:${project.id}`,
      label: project.name,
      color: project.color,
    };
  }
  // A task's exam counts as studying for it.
  const exam = sources.exams.find((each) => each.id === task?.examId);
  if (exam) {
    return { key: `exam:${exam.id}`, label: exam.subject, color: "violet" };
  }
  return { key: "none", label: "Other tasks", color: "slate" };
}

/** The Monday a week before. */
export function previousWeek(date: string): string {
  return addDays(weekDates(date)[0] ?? date, -7);
}
