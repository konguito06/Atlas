import {
  describeDueDate,
  PRIORITY_LABELS,
  type Project,
  type Task,
} from "@atlas/core";
import { Repeat } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { ENTRY_COLORS } from "@/features/timetable/entry-colors";
import { cn } from "@/lib/utils";

interface TaskRowProps {
  task: Task;
  /** Today's date, YYYY-MM-DD, to phrase the due date against. */
  today: string;
  overdue?: boolean;
  project?: Project;
  /** How many of its subtasks are done, when it has any. */
  subtasks?: { done: number; total: number };
  onToggle: () => void;
  /** Leave out where a task can be ticked but not opened. */
  onOpen?: () => void;
}

/** How long a ticked task shows itself done before it moves to Done. */
const SETTLE_MS = 420;

const reducedMotion = () =>
  typeof window.matchMedia === "function" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * One task in a list: a tick box, its title and what matters about it.
 * Ticking it off is a small moment: the box fills, a line is drawn through
 * the title, and only then does the task move to where done tasks go.
 */
export function TaskRow({
  task,
  today,
  overdue,
  project,
  subtasks,
  onToggle,
  onOpen,
}: TaskRowProps) {
  // Ticked, and showing it, before the change is passed on.
  const [settling, setSettling] = useState(false);
  const pending = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const toggle = useRef(onToggle);
  toggle.current = onToggle;
  // Leaving the list mid-way still ticks it off.
  useEffect(
    () => () => {
      if (pending.current !== undefined) {
        clearTimeout(pending.current);
        toggle.current();
      }
    },
    [],
  );
  const done = task.status === "done" || settling;

  function handleToggle() {
    if (settling) return;
    if (task.status === "done" || reducedMotion()) {
      onToggle();
      return;
    }
    setSettling(true);
    pending.current = setTimeout(() => {
      pending.current = undefined;
      setSettling(false);
      toggle.current();
    }, SETTLE_MS);
  }

  const title = (
    <span
      className={cn(
        "atlas-strike block truncate transition-colors duration-(--motion-base)",
        done && "text-muted-foreground",
        done && "atlas-strike-on",
        settling && "atlas-strike-drawing",
      )}
    >
      {task.title}
    </span>
  );

  return (
    <li
      className={cn(
        "flex items-center gap-3 py-2 text-sm transition-opacity duration-(--motion-slow)",
        settling && "opacity-70",
      )}
    >
      <input
        type="checkbox"
        checked={done}
        aria-label={`Mark ${task.title} as ${done ? "not done" : "done"}`}
        onChange={handleToggle}
        className="atlas-check"
      />
      {onOpen ? (
        <button
          type="button"
          aria-label={`Open ${task.title}`}
          onClick={onOpen}
          className="min-w-0 flex-1 rounded-sm text-left outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          {title}
        </button>
      ) : (
        <span className="min-w-0 flex-1">{title}</span>
      )}

      <span className="flex shrink-0 items-center gap-3 text-muted-foreground">
        {task.status === "doing" && <span>In progress</span>}
        {subtasks && subtasks.total > 0 && (
          <span className="tabular-nums">
            {subtasks.done}/{subtasks.total}
          </span>
        )}
        {task.priority !== "none" && (
          <span
            className={cn(
              task.priority === "high" && "font-medium text-foreground",
            )}
          >
            {PRIORITY_LABELS[task.priority]}
          </span>
        )}
        {project && (
          <span className="flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className={cn(
                "size-2 rounded-full",
                ENTRY_COLORS[project.color].swatch,
              )}
            />
            {project.name}
          </span>
        )}
        {task.repeat && (
          <Repeat
            role="img"
            aria-label="Repeats"
            strokeWidth={1.75}
            className="size-3.5"
          />
        )}
        {task.dueDate && (
          <span className={cn("tabular-nums", overdue && "text-destructive")}>
            {describeDueDate(task.dueDate, today)}
            {task.dueTime && ` at ${task.dueTime}`}
          </span>
        )}
      </span>
    </li>
  );
}
