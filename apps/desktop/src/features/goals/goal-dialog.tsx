import {
  type AtlasData,
  GOAL_NOTES_MAX_LENGTH,
  GOAL_TITLE_MAX_LENGTH,
  GOAL_UNIT_MAX_LENGTH,
  type Goal,
  type GoalLink,
  goalLinkNames,
  useDeleteGoal,
  useHabits,
  useProjects,
  useTasks,
  validateGoal,
} from "@atlas/core";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { X } from "lucide-react";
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
import { Textarea } from "@/components/ui/textarea";

const KIND_NAMES = { task: "Task", project: "Project", habit: "Habit" };

const sameLink = (a: GoalLink, b: GoalLink) =>
  a.kind === b.kind && a.targetId === b.targetId;

/**
 * Adds a goal, or changes one: its title, why, date, measure and what leads
 * to it. Everything saves together with Save.
 */
export function GoalDialog({
  data,
  workspaceId,
  goal,
  onClose,
}: {
  data: AtlasData;
  workspaceId: string;
  /** Left out to add a new one. */
  goal?: Goal;
  onClose: () => void;
}) {
  const ids = {
    title: useId(),
    notes: useId(),
    date: useId(),
    current: useId(),
    target: useId(),
    unit: useId(),
    link: useId(),
  };
  const [title, setTitle] = useState(goal?.title ?? "");
  const [notes, setNotes] = useState(goal?.notes ?? "");
  const [targetDate, setTargetDate] = useState(goal?.targetDate ?? "");
  const [measured, setMeasured] = useState(goal?.measure != null);
  const [current, setCurrent] = useState(String(goal?.measure?.current ?? 0));
  const [target, setTarget] = useState(String(goal?.measure?.target ?? ""));
  const [unit, setUnit] = useState(goal?.measure?.unit ?? "");
  const [links, setLinks] = useState<GoalLink[]>(goal?.links ?? []);
  const [message, setMessage] = useState<string>();
  const tasks = useTasks(data, workspaceId);
  const projects = useProjects(data, workspaceId);
  const habits = useHabits(data, workspaceId);
  const remove = useDeleteGoal(data, workspaceId);
  const queryClient = useQueryClient();
  const sources = {
    tasks: tasks.data ?? [],
    projects: projects.data ?? [],
    habits: habits.data ?? [],
  };
  const named = goalLinkNames(
    {
      ...(goal ?? {
        id: "",
        title,
        notes,
        targetDate: null,
        measure: null,
        achievedAt: null,
        createdAt: "",
      }),
      links,
    },
    sources,
  );
  const open = sources.tasks.filter(
    (task) => task.parentId === null && task.status !== "done",
  );

  const save = useMutation({
    mutationFn: async (
      change: Parameters<typeof data.updateGoal>[1] & {
        achievedAt?: string | null;
      },
    ) => {
      const draft = validateGoal({
        title,
        notes,
        targetDate: targetDate || null,
        measure: measured
          ? {
              current: current.trim() === "" ? Number.NaN : Number(current),
              target: target.trim() === "" ? Number.NaN : Number(target),
              unit,
            }
          : null,
      });
      if (!draft.ok) throw new Error(draft.message);
      const saved = goal
        ? await data.updateGoal(goal.id, { ...draft.value, ...change })
        : await data.createGoal({
            id: crypto.randomUUID(),
            workspaceId,
            ...draft.value,
          });
      const before = goal?.links ?? [];
      for (const link of links) {
        if (!before.some((each) => sameLink(each, link))) {
          await data.linkGoal(saved.id, link);
        }
      }
      for (const link of before) {
        if (!links.some((each) => sameLink(each, link))) {
          await data.unlinkGoal(saved.id, link);
        }
      }
    },
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: ["goals", workspaceId] }),
    onSuccess: onClose,
  });
  const pending = save.isPending || remove.isPending;
  const error = message ?? save.error?.message ?? remove.error?.message;

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setMessage(undefined);
    save.mutate({});
  }

  function addLink(value: string) {
    const [kind, targetId] = value.split(":") as [GoalLink["kind"], string];
    if (!targetId) return;
    const link = { kind, targetId };
    if (!links.some((each) => sameLink(each, link))) setLinks([...links, link]);
  }

  return (
    <Dialog open onOpenChange={(isOpen) => !isOpen && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <form onSubmit={handleSubmit} noValidate className="grid gap-4">
          <DialogHeader>
            <DialogTitle>{goal ? "Goal" : "New goal"}</DialogTitle>
          </DialogHeader>

          <div className="grid gap-1.5">
            <Label htmlFor={ids.title}>Title</Label>
            <Input
              id={ids.title}
              value={title}
              maxLength={GOAL_TITLE_MAX_LENGTH}
              placeholder="Pass Statistics"
              onChange={(event) => setTitle(event.target.value)}
            />
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor={ids.notes}>Why (optional)</Label>
            <Textarea
              id={ids.notes}
              value={notes}
              maxLength={GOAL_NOTES_MAX_LENGTH}
              onChange={(event) => setNotes(event.target.value)}
            />
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor={ids.date}>By (optional)</Label>
            <Input
              id={ids.date}
              type="date"
              value={targetDate}
              onChange={(event) => setTargetDate(event.target.value)}
            />
          </div>

          <label className="flex items-center gap-2 text-sm font-medium">
            <input
              type="checkbox"
              checked={measured}
              onChange={(event) => setMeasured(event.target.checked)}
              className="atlas-check"
            />
            Measure it with a number
          </label>
          {measured && (
            <div className="grid grid-cols-3 gap-3">
              <div className="grid gap-1.5">
                <Label htmlFor={ids.current}>So far</Label>
                <Input
                  id={ids.current}
                  type="number"
                  min={0}
                  step="any"
                  value={current}
                  onChange={(event) => setCurrent(event.target.value)}
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor={ids.target}>Target</Label>
                <Input
                  id={ids.target}
                  type="number"
                  min={0}
                  step="any"
                  value={target}
                  onChange={(event) => setTarget(event.target.value)}
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor={ids.unit}>Unit</Label>
                <Input
                  id={ids.unit}
                  value={unit}
                  maxLength={GOAL_UNIT_MAX_LENGTH}
                  placeholder="km"
                  onChange={(event) => setUnit(event.target.value)}
                />
              </div>
            </div>
          )}

          <div className="grid gap-1.5">
            <Label htmlFor={ids.link}>Leads to it</Label>
            {named.length > 0 && (
              <ul aria-label="Linked" className="flex flex-wrap gap-1.5">
                {named.map((link) => (
                  <li
                    key={`${link.kind}:${link.targetId}`}
                    className="flex items-center gap-1 rounded-full border border-border py-0.5 pr-1 pl-2.5 text-xs"
                  >
                    <span className="text-muted-foreground">
                      {KIND_NAMES[link.kind]}:
                    </span>
                    {link.name}
                    <button
                      type="button"
                      aria-label={`Unlink ${link.name}`}
                      onClick={() =>
                        setLinks(links.filter((each) => !sameLink(each, link)))
                      }
                      className="grid size-5 place-items-center rounded-full outline-none hover:bg-foreground/6 focus-visible:ring-3 focus-visible:ring-ring/50"
                    >
                      <X className="size-3" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <NativeSelect
              id={ids.link}
              value=""
              onChange={(event) => addLink(event.target.value)}
            >
              <option value="">Link a task, project or habit…</option>
              {open.length > 0 && (
                <optgroup label="Tasks">
                  {open.map((task) => (
                    <option key={task.id} value={`task:${task.id}`}>
                      {task.title}
                    </option>
                  ))}
                </optgroup>
              )}
              {sources.projects.length > 0 && (
                <optgroup label="Projects">
                  {sources.projects.map((project) => (
                    <option key={project.id} value={`project:${project.id}`}>
                      {project.name}
                    </option>
                  ))}
                </optgroup>
              )}
              {sources.habits.length > 0 && (
                <optgroup label="Habits">
                  {sources.habits.map((habit) => (
                    <option key={habit.id} value={`habit:${habit.id}`}>
                      {habit.name}
                    </option>
                  ))}
                </optgroup>
              )}
            </NativeSelect>
            <p className="text-sm text-muted-foreground">
              A project counts all its tasks; a habit counts how often it was
              kept.
            </p>
          </div>

          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}

          <DialogFooter>
            {goal && (
              <Button
                type="button"
                variant="destructive"
                className="sm:mr-auto"
                disabled={pending}
                onClick={() => remove.mutate(goal.id, { onSuccess: onClose })}
              >
                Delete goal
              </Button>
            )}
            {goal && (
              <Button
                type="button"
                variant="outline"
                disabled={pending}
                onClick={() =>
                  save.mutate({
                    achievedAt: goal.achievedAt
                      ? null
                      : new Date().toISOString(),
                  })
                }
              >
                {goal.achievedAt ? "Reopen" : "Mark achieved"}
              </Button>
            )}
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              {goal ? "Save" : "Add goal"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
