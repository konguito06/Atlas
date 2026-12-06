import {
  type AtlasData,
  type CaptureKind,
  captureEvent,
  captureTask,
  describeCapture,
  parseCapture,
  switchCapture,
  toLocalDate,
  useCreateEvent,
  useCreateTask,
  validateEvent,
  validateTask,
} from "@atlas/core";
import { CalendarDays, CornerDownLeft, SquareCheck, Zap } from "lucide-react";
import { type FormEvent, useEffect, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { useReminderDefault } from "@/lib/reminder-defaults";
import { useNow } from "@/lib/use-now";

const KINDS = [
  { value: "task", label: "Task", icon: SquareCheck },
  { value: "event", label: "Event", icon: CalendarDays },
] as const;

/**
 * Quick capture: one line in plain English becomes a task or an event.
 * What it was read as is shown as it is typed, and the person can switch
 * between task and event before adding it.
 */
export function QuickCapture({
  data,
  workspaceId,
  open,
  onOpenChange,
  onAdded,
}: {
  data: AtlasData;
  workspaceId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Said back once something is added, such as “Added “Dentist” to Tue 17 Nov”. */
  onAdded?: (message: string) => void;
}) {
  const now = useNow(30_000);
  const today = toLocalDate(now);
  const [line, setLine] = useState("");
  // Set when the person picks a kind; otherwise the line decides.
  const [chosen, setChosen] = useState<CaptureKind>();
  const createTask = useCreateTask(data, workspaceId);
  const createEvent = useCreateEvent(data, workspaceId);
  const [reminder] = useReminderDefault("event");
  const [error, setError] = useState<string>();

  // Start clean each time it opens.
  useEffect(() => {
    if (open) {
      setLine("");
      setChosen(undefined);
      setError(undefined);
    }
  }, [open]);

  const read = parseCapture(line, now);
  const capture = chosen ? switchCapture(read, chosen) : read;
  const pending = createTask.isPending || createEvent.isPending;

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!line.trim() || pending) return;
    setError(undefined);
    const when = describeCapture(capture, today);
    if (capture.kind === "task") {
      const draft = validateTask(captureTask(capture));
      if (!draft.ok) return setError(draft.message);
      createTask.mutate(
        { id: crypto.randomUUID(), ...draft.value },
        {
          onSuccess: (created) => {
            onAdded?.(`Added the task “${created.title}” · ${when}`);
            onOpenChange(false);
          },
          onError: (cause) => setError(cause.message),
        },
      );
    } else {
      const draft = validateEvent({
        ...captureEvent(capture, today),
        reminder: capture.startMinute === null ? null : reminder,
      });
      if (!draft.ok) return setError(draft.message);
      createEvent.mutate(
        { id: crypto.randomUUID(), ...draft.value },
        {
          onSuccess: (created) => {
            onAdded?.(`Added the event “${created.title}” · ${when}`);
            onOpenChange(false);
          },
          onError: (cause) => setError(cause.message),
        },
      );
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="top-[16%] translate-y-0 gap-0 overflow-hidden p-0 sm:max-w-xl"
      >
        <DialogTitle className="sr-only">Quick capture</DialogTitle>
        <DialogDescription className="sr-only">
          Type a task or an event in plain words, such as “dentist next Tuesday
          3pm”, and press Return to add it.
        </DialogDescription>
        <form onSubmit={handleSubmit}>
          <div className="flex items-center gap-3 border-b border-border px-4">
            <Zap
              aria-hidden="true"
              strokeWidth={1.75}
              className="size-4 shrink-0 text-signal"
            />
            <input
              aria-label="Quick capture"
              value={line}
              placeholder="Dentist next Tuesday 3pm, or essay due Friday !high"
              autoComplete="off"
              spellCheck={false}
              autoFocus
              onChange={(event) => {
                setLine(event.target.value);
                setError(undefined);
              }}
              className="h-12 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground"
            />
          </div>
          <div className="flex min-h-12 items-center justify-between gap-4 px-4 py-2">
            {line.trim() ? (
              <p aria-live="polite" className="min-w-0 text-sm">
                <span className="font-medium">
                  {capture.title || "Untitled"}
                </span>
                <span className="text-muted-foreground">
                  {" · "}
                  {describeCapture(capture, today)}
                </span>
              </p>
            ) : (
              <p className="text-sm text-muted-foreground">
                A time makes an event; a date, “due” or “by” makes a task.
              </p>
            )}
            <div className="flex shrink-0 items-center gap-3">
              <SegmentedControl
                label="Add as"
                value={capture.kind}
                options={KINDS}
                onChange={setChosen}
              />
              <button
                type="submit"
                disabled={!line.trim() || pending}
                aria-label="Add"
                className="grid size-8 place-items-center rounded-lg bg-primary text-primary-foreground outline-none transition-opacity focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-40"
              >
                <CornerDownLeft className="size-4" aria-hidden="true" />
              </button>
            </div>
          </div>
          {error && (
            <p role="alert" className="px-4 pb-3 text-sm text-destructive">
              {error}
            </p>
          )}
        </form>
      </DialogContent>
    </Dialog>
  );
}
