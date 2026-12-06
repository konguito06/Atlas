import { describeReminder, REMINDER_CHOICES } from "@atlas/core";
import { useId } from "react";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";

/** How long before something to be reminded of it, or not at all. */
export function ReminderField({
  value,
  onChange,
  label = "Reminder",
}: {
  value: number | null;
  onChange: (minutes: number | null) => void;
  label?: string;
}) {
  const id = useId();
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <ReminderSelect id={id} value={value} onChange={onChange} />
    </div>
  );
}

export function ReminderSelect({
  id,
  value,
  onChange,
  label,
}: {
  id?: string;
  value: number | null;
  onChange: (minutes: number | null) => void;
  /** For a select without a visible label. */
  label?: string;
}) {
  return (
    <NativeSelect
      id={id}
      aria-label={label}
      value={value === null ? "none" : String(value)}
      onChange={(event) =>
        onChange(
          event.target.value === "none" ? null : Number(event.target.value),
        )
      }
    >
      {REMINDER_CHOICES.map((minutes) => (
        <option
          key={minutes ?? "none"}
          value={minutes === null ? "none" : String(minutes)}
        >
          {describeReminder(minutes)}
        </option>
      ))}
    </NativeSelect>
  );
}
