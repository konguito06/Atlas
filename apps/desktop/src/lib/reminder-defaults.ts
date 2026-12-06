import { REMINDER_CHOICES } from "@atlas/core";
import { usePreference } from "./preferences";

// The reminder a new event or exam starts with. A choice about how this
// Mac nudges its owner, so it is kept with the other device preferences.

const CHOICES = REMINDER_CHOICES.map((minutes) =>
  minutes === null ? "none" : String(minutes),
);

const FALLBACK = { event: "15", exam: "1440" } as const;

/** The default reminder for new events or exams, in minutes or null. */
export function useReminderDefault(
  kind: "event" | "exam",
): [number | null, (minutes: number | null) => void] {
  const [choice, setChoice] = usePreference(
    `atlas.reminder.${kind}`,
    CHOICES,
    FALLBACK[kind],
  );
  return [
    choice === "none" ? null : Number(choice),
    (minutes) => setChoice(minutes === null ? "none" : String(minutes)),
  ];
}
