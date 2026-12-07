import {
  type AtlasData,
  addDays,
  checksByHabit,
  describeHabitDays,
  type Habit,
  habitDueOn,
  habitRate,
  habitStreak,
  toLocalDate,
  useHabitChecks,
  useHabits,
  useSetHabitCheck,
  weekDates,
  weekdayName,
  weekdayOf,
} from "@atlas/core";
import { Check } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ENTRY_COLORS } from "@/features/timetable/entry-colors";
import { useNow } from "@/lib/use-now";
import { cn } from "@/lib/utils";
import { HabitDialog } from "./habit-dialog";

/** How far back the record is read, for streaks and the last 30 days. */
const HISTORY_DAYS = 400;

/** "5 days in a row", or nothing for none. */
export function describeStreak(streak: number): string {
  return streak === 0
    ? "No streak yet"
    : `${streak} ${streak === 1 ? "day" : "days"} in a row`;
}

/**
 * Habits: each with this week's days to tick, its streak, and how often it
 * was kept in the last 30 days.
 */
export function HabitsView({
  data,
  workspaceId,
}: {
  data: AtlasData;
  workspaceId: string;
}) {
  const today = toLocalDate(useNow());
  const week = weekDates(today);
  const habits = useHabits(data, workspaceId);
  const checks = useHabitChecks(
    data,
    workspaceId,
    addDays(today, -HISTORY_DAYS),
    week[6] ?? today,
  );
  const setCheck = useSetHabitCheck(data, workspaceId);
  // "new" while adding one; otherwise the id of the habit that is open.
  const [open, setOpen] = useState<string>();
  const done = checksByHabit(checks.data ?? []);
  const list = habits.data ?? [];
  const openHabit = list.find((habit) => habit.id === open);
  const error = habits.error ?? checks.error ?? setCheck.error;

  function row(habit: Habit) {
    const dates = done.get(habit.id) ?? new Set<string>();
    const streak = habitStreak(habit, dates, today);
    const rate = habitRate(habit, dates, today);
    return (
      <li key={habit.id} className="flex items-center gap-4 py-3 text-sm">
        <span
          aria-hidden="true"
          className={cn(
            "size-2.5 shrink-0 rounded-full",
            ENTRY_COLORS[habit.color].swatch,
          )}
        />
        <div className="min-w-0 flex-1">
          <button
            type="button"
            aria-label={`Open ${habit.name}`}
            onClick={() => setOpen(habit.id)}
            className="block max-w-full truncate rounded-sm text-left font-medium outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            {habit.name}
          </button>
          <p className="text-muted-foreground">
            {describeHabitDays(habit.days)} · {describeStreak(streak)}
            {rate.due > 0 && ` · ${rate.done} of ${rate.due} in 30 days`}
          </p>
        </div>
        <ul
          aria-label={`${habit.name} this week`}
          className="flex shrink-0 gap-1"
        >
          {week.map((date) => {
            const label = `${habit.name}, ${weekdayName(weekdayOf(date))}`;
            if (!habitDueOn(habit, date)) {
              return (
                <li
                  key={date}
                  aria-hidden="true"
                  className="grid size-8 place-items-center text-muted-foreground/50"
                >
                  ·
                </li>
              );
            }
            const ticked = dates.has(date);
            const future = date > today;
            return (
              <li key={date}>
                <button
                  type="button"
                  aria-label={label}
                  aria-pressed={ticked}
                  disabled={future}
                  onClick={() =>
                    setCheck.mutate({
                      habitId: habit.id,
                      date,
                      done: !ticked,
                    })
                  }
                  className={cn(
                    "grid size-8 place-items-center rounded-full border text-xs outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-40",
                    ticked
                      ? "border-transparent bg-primary text-primary-foreground"
                      : "border-border hover:bg-foreground/6",
                    date === today && !ticked && "border-signal/60",
                  )}
                >
                  {ticked ? (
                    <Check className="size-3.5" strokeWidth={2.5} />
                  ) : (
                    weekdayName(weekdayOf(date), "short").slice(0, 1)
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      </li>
    );
  }

  return (
    <section className="mx-auto w-full max-w-3xl px-12 pt-8 pb-16">
      <div className="flex flex-wrap items-end gap-2">
        <h1 className="mr-auto font-heading text-4xl tracking-tight">Habits</h1>
        <Button onClick={() => setOpen("new")}>New habit</Button>
      </div>

      {error && (
        <p role="alert" className="mt-3 text-sm text-destructive">
          {error.message}
        </p>
      )}

      {habits.isSuccess && list.length === 0 && (
        <p className="mt-10 text-sm text-muted-foreground">
          No habits yet. Add one, pick its days, and tick it off each day it is
          done.
        </p>
      )}

      {list.length > 0 && (
        <ul
          aria-label="Habits"
          className="atlas-stagger mt-10 divide-y divide-border"
        >
          {list.map(row)}
        </ul>
      )}

      {(open === "new" || openHabit) && (
        <HabitDialog
          key={open}
          data={data}
          workspaceId={workspaceId}
          habit={openHabit}
          onClose={() => setOpen(undefined)}
        />
      )}
    </section>
  );
}
