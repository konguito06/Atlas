import {
  describeRepeat,
  REPEAT_INTERVAL_MAX,
  type RepeatFrequency,
  type RepeatRule,
  toLocalDate,
  WEEKDAYS,
  type Weekday,
  weekdayName,
} from "@atlas/core";
import { useId } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { cn } from "@/lib/utils";

const FREQUENCY_OPTIONS: Array<{ value: RepeatFrequency; label: string }> = [
  { value: "daily", label: "Every day" },
  { value: "weekly", label: "Every week" },
  { value: "monthly", label: "Every month" },
  { value: "yearly", label: "Every year" },
];

const UNITS: Record<RepeatFrequency, string> = {
  daily: "days",
  weekly: "weeks",
  monthly: "months",
  yearly: "years",
};

/**
 * How something repeats: never, or every so many days, weeks (on chosen
 * weekdays), months or years, until a date or forever.
 */
export function RepeatFields({
  value,
  start,
  onChange,
}: {
  value: RepeatRule | null;
  /** The first date, which the rule counts from. */
  start: string;
  onChange: (rule: RepeatRule | null) => void;
}) {
  const ids = {
    frequency: useId(),
    interval: useId(),
    ends: useId(),
    until: useId(),
  };

  return (
    <div className="grid gap-3">
      <div className="grid gap-1.5">
        <Label htmlFor={ids.frequency}>Repeat</Label>
        <NativeSelect
          id={ids.frequency}
          value={value?.frequency ?? ""}
          onChange={(event) => {
            const frequency = event.target.value as RepeatFrequency | "";
            onChange(
              frequency
                ? {
                    frequency,
                    interval: value?.interval ?? 1,
                    weekdays: [],
                    until: value?.until ?? null,
                  }
                : null,
            );
          }}
        >
          <option value="">Never</option>
          {FREQUENCY_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </NativeSelect>
      </div>

      {value && (
        <>
          <div className="grid grid-cols-2 items-end gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor={ids.interval}>Every</Label>
              <div className="flex items-center gap-2">
                <Input
                  id={ids.interval}
                  type="number"
                  min={1}
                  max={REPEAT_INTERVAL_MAX}
                  value={value.interval}
                  className="w-20"
                  onChange={(event) =>
                    onChange({
                      ...value,
                      interval: Math.min(
                        REPEAT_INTERVAL_MAX,
                        Math.max(1, Number(event.target.value) || 1),
                      ),
                    })
                  }
                />
                <span className="text-sm text-muted-foreground">
                  {UNITS[value.frequency]}
                </span>
              </div>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor={ids.ends}>Repeat ends</Label>
              <NativeSelect
                id={ids.ends}
                value={value.until === null ? "never" : "on"}
                onChange={(event) =>
                  onChange({
                    ...value,
                    until: event.target.value === "on" ? start || null : null,
                  })
                }
              >
                <option value="never">Never</option>
                <option value="on">On a date</option>
              </NativeSelect>
            </div>
          </div>

          {value.until !== null && (
            <div className="grid gap-1.5">
              <Label htmlFor={ids.until}>Last date</Label>
              <Input
                id={ids.until}
                type="date"
                value={value.until}
                min={start}
                onChange={(event) =>
                  onChange({ ...value, until: event.target.value || null })
                }
              />
            </div>
          )}

          {value.frequency === "weekly" && (
            <fieldset className="grid gap-1.5">
              <legend className="mb-1.5 text-sm leading-none font-medium">
                On
              </legend>
              <div className="flex flex-wrap gap-1">
                {WEEKDAYS.map((day: Weekday) => {
                  const on = value.weekdays.includes(day);
                  return (
                    <button
                      key={day}
                      type="button"
                      aria-pressed={on}
                      aria-label={weekdayName(day)}
                      onClick={() =>
                        onChange({
                          ...value,
                          weekdays: on
                            ? value.weekdays.filter((other) => other !== day)
                            : [...value.weekdays, day].sort((a, b) => a - b),
                        })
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
            </fieldset>
          )}

          {start && (
            <p className="text-sm text-muted-foreground">
              {describeRepeat(start, value, toLocalDate(new Date()))}
            </p>
          )}
        </>
      )}
    </div>
  );
}
