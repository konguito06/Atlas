import {
  ALL_WEEKDAYS,
  type AtlasData,
  describeHabitDays,
  HABIT_NAME_MAX_LENGTH,
  type Habit,
  TIMETABLE_COLORS,
  type TimetableColor,
  useCreateHabit,
  useDeleteHabit,
  useUpdateHabit,
  validateHabit,
  type Weekday,
  weekdayName,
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
import { ENTRY_COLORS } from "@/features/timetable/entry-colors";
import { cn } from "@/lib/utils";

/** Adds a habit, or changes or deletes one. */
export function HabitDialog({
  data,
  workspaceId,
  habit,
  onClose,
}: {
  data: AtlasData;
  workspaceId: string;
  /** Left out to add a new one. */
  habit?: Habit;
  onClose: () => void;
}) {
  const ids = { name: useId(), color: useId() };
  const [name, setName] = useState(habit?.name ?? "");
  const [days, setDays] = useState<Weekday[]>(habit?.days ?? ALL_WEEKDAYS);
  const [color, setColor] = useState<TimetableColor>(habit?.color ?? "green");
  const [message, setMessage] = useState<string>();
  const create = useCreateHabit(data, workspaceId);
  const update = useUpdateHabit(data, workspaceId);
  const remove = useDeleteHabit(data, workspaceId);
  const pending = create.isPending || update.isPending || remove.isPending;
  const error =
    message ??
    create.error?.message ??
    update.error?.message ??
    remove.error?.message;

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const draft = validateHabit({ name, days, color });
    if (!draft.ok) return setMessage(draft.message);
    setMessage(undefined);
    if (habit) {
      update.mutate({ id: habit.id, ...draft.value }, { onSuccess: onClose });
    } else {
      create.mutate(draft.value, { onSuccess: onClose });
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <form onSubmit={handleSubmit} noValidate className="grid gap-4">
          <DialogHeader>
            <DialogTitle>{habit ? "Habit" : "New habit"}</DialogTitle>
          </DialogHeader>

          <div className="grid gap-1.5">
            <Label htmlFor={ids.name}>Name</Label>
            <Input
              id={ids.name}
              value={name}
              maxLength={HABIT_NAME_MAX_LENGTH}
              placeholder="Read 20 minutes"
              onChange={(event) => setName(event.target.value)}
            />
          </div>

          <fieldset className="grid gap-1.5">
            <legend className="mb-1.5 text-sm font-medium">Days</legend>
            <div className="flex flex-wrap gap-1">
              {ALL_WEEKDAYS.map((day) => {
                const on = days.includes(day);
                return (
                  <button
                    key={day}
                    type="button"
                    aria-pressed={on}
                    aria-label={weekdayName(day)}
                    onClick={() =>
                      setDays(
                        on
                          ? days.filter((other) => other !== day)
                          : [...days, day].sort((a, b) => a - b),
                      )
                    }
                    className={cn(
                      "h-8 w-10 rounded-md text-sm outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50",
                      on
                        ? "bg-accent font-medium text-accent-foreground"
                        : "text-muted-foreground hover:bg-foreground/6",
                    )}
                  >
                    {weekdayName(day, "short")}
                  </button>
                );
              })}
            </div>
            <p className="text-sm text-muted-foreground">
              {days.length > 0 ? describeHabitDays(days) : "No days picked"}
            </p>
          </fieldset>

          <div className="grid gap-1.5">
            <Label htmlFor={ids.color}>Colour</Label>
            <NativeSelect
              id={ids.color}
              value={color}
              onChange={(event) =>
                setColor(event.target.value as TimetableColor)
              }
            >
              {TIMETABLE_COLORS.map((each) => (
                <option key={each} value={each}>
                  {ENTRY_COLORS[each].name}
                </option>
              ))}
            </NativeSelect>
          </div>

          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}

          <DialogFooter>
            {habit && (
              <Button
                type="button"
                variant="destructive"
                className="sm:mr-auto"
                disabled={pending}
                onClick={() => remove.mutate(habit.id, { onSuccess: onClose })}
              >
                Delete habit
              </Button>
            )}
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              {habit ? "Save" : "Add habit"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
