import {
  type AtlasData,
  addDays,
  describeCountdown,
  describeMeasure,
  formatLocalDate,
  type Goal,
  goalProgress,
  sortGoals,
  toLocalDate,
  useGoals,
  useHabitChecks,
  useHabits,
  useTasks,
} from "@atlas/core";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useNow } from "@/lib/use-now";
import { cn } from "@/lib/utils";
import { GoalDialog } from "./goal-dialog";

/**
 * Goals: what the person is working towards, open ones by date, each with
 * its progress from its measure, its tasks and its habits.
 */
export function GoalsView({
  data,
  workspaceId,
}: {
  data: AtlasData;
  workspaceId: string;
}) {
  const today = toLocalDate(useNow());
  const goals = useGoals(data, workspaceId);
  const tasks = useTasks(data, workspaceId);
  const habits = useHabits(data, workspaceId);
  const checks = useHabitChecks(data, workspaceId, addDays(today, -40), today);
  // "new" while adding one; otherwise the id of the goal that is open.
  const [open, setOpen] = useState<string>();
  const list = sortGoals(goals.data ?? []);
  const active = list.filter((goal) => goal.achievedAt === null);
  const achieved = list.filter((goal) => goal.achievedAt !== null);
  const openGoal = list.find((goal) => goal.id === open);
  const error = goals.error ?? tasks.error ?? habits.error ?? checks.error;

  function row(goal: Goal) {
    const progress = goalProgress(
      goal,
      {
        tasks: tasks.data ?? [],
        habits: habits.data ?? [],
        checks: checks.data ?? [],
      },
      today,
    );
    const percent =
      progress.fraction === null ? null : Math.round(progress.fraction * 100);
    const details = [
      progress.measure && describeMeasure(progress.measure),
      progress.tasks &&
        `${progress.tasks.done} of ${progress.tasks.total} tasks`,
      ...progress.habits.map(
        (each) => `${each.habit.name}: ${each.done} of ${each.due} days`,
      ),
    ].filter(Boolean);
    const late =
      goal.achievedAt === null &&
      progress.daysLeft !== null &&
      progress.daysLeft < 0;
    return (
      <li key={goal.id} className="py-4 text-sm">
        <div className="flex items-baseline gap-4">
          <button
            type="button"
            aria-label={`Open ${goal.title}`}
            onClick={() => setOpen(goal.id)}
            className="min-w-0 flex-1 truncate rounded-sm text-left font-medium outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            {goal.title}
          </button>
          <span
            className={cn(
              "shrink-0 tabular-nums",
              late ? "text-signal" : "text-muted-foreground",
            )}
          >
            {goal.achievedAt
              ? `Achieved ${formatLocalDate(toLocalDate(new Date(goal.achievedAt)), today)}`
              : goal.targetDate
                ? `By ${formatLocalDate(goal.targetDate, today)} · ${describeCountdown(goal.targetDate, today)}`
                : "No date"}
          </span>
        </div>
        {percent !== null && (
          <div className="mt-2 flex items-center gap-3">
            <div
              role="progressbar"
              aria-label={`${goal.title} progress`}
              aria-valuenow={percent}
              aria-valuemin={0}
              aria-valuemax={100}
              className="h-1.5 flex-1 overflow-hidden rounded-full bg-foreground/8"
            >
              <div
                className="h-full rounded-full bg-primary transition-[width] duration-500 ease-out motion-reduce:transition-none"
                style={{ width: `${percent}%` }}
              />
            </div>
            <span className="w-10 shrink-0 text-right text-muted-foreground tabular-nums">
              {percent}%
            </span>
          </div>
        )}
        {details.length > 0 && (
          <p className="mt-1.5 text-muted-foreground">{details.join(" · ")}</p>
        )}
      </li>
    );
  }

  return (
    <section className="mx-auto w-full max-w-3xl px-12 pt-8 pb-16">
      <div className="flex flex-wrap items-end gap-2">
        <h1 className="mr-auto font-heading text-4xl tracking-tight">Goals</h1>
        <Button onClick={() => setOpen("new")}>New goal</Button>
      </div>

      {error && (
        <p role="alert" className="mt-3 text-sm text-destructive">
          {error.message}
        </p>
      )}

      {goals.isSuccess && list.length === 0 && (
        <p className="mt-10 text-sm text-muted-foreground">
          No goals yet. Add one, give it a date or a number to reach, and link
          the tasks, projects and habits that lead to it.
        </p>
      )}

      {active.length > 0 && (
        <ul
          aria-label="Goals"
          className="atlas-stagger mt-8 divide-y divide-border"
        >
          {active.map(row)}
        </ul>
      )}
      {achieved.length > 0 && (
        <div className="mt-10">
          <h2 className="font-heading text-xl">Achieved</h2>
          <ul
            aria-label="Achieved"
            className="mt-2 divide-y divide-border text-muted-foreground"
          >
            {achieved.map(row)}
          </ul>
        </div>
      )}

      {(open === "new" || openGoal) && (
        <GoalDialog
          key={open}
          data={data}
          workspaceId={workspaceId}
          goal={openGoal}
          onClose={() => setOpen(undefined)}
        />
      )}
    </section>
  );
}
