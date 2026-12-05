import {
  type AtlasData,
  DISPLAY_LOCALE,
  type DocumentLink,
  formatLocalDate,
  type LinkKind,
  lastLinkedEvent,
  linksOfDocument,
  sameLink,
  TRASH_RETENTION_DAYS,
  toLocalDate,
  useDocumentLinks,
  useEvents,
  useExams,
  useLinkActions,
  useOrganizeDocument,
  useTasks,
} from "@atlas/core";
import {
  CalendarDays,
  CircleCheck,
  GraduationCap,
  type LucideIcon,
  X,
} from "lucide-react";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { Destination } from "@/features/workspace/destination";

const ICONS: Record<LinkKind, LucideIcon> = {
  task: CircleCheck,
  event: CalendarDays,
  exam: GraduationCap,
};

const KIND_LABELS: Record<LinkKind, string> = {
  task: "Tasks",
  event: "Events",
  exam: "Exams",
};

/** Something a document can be linked to, as the picker and list show it. */
interface Target {
  kind: LinkKind;
  id: string;
  name: string;
  /** A date or state, in words. */
  detail: string;
  /** Sorts the picker: what is coming soonest first. */
  sortKey: string;
  destination: Destination;
}

function useTargets(data: AtlasData, workspaceId: string): Target[] {
  const tasks = useTasks(data, workspaceId);
  const events = useEvents(data, workspaceId);
  const exams = useExams(data, workspaceId);
  const today = toLocalDate(new Date());
  return [
    ...(tasks.data ?? []).map(
      (task): Target => ({
        kind: "task",
        id: task.id,
        name: task.title,
        detail:
          task.status === "done"
            ? "Done"
            : task.dueDate
              ? `Due ${formatLocalDate(task.dueDate, today)}`
              : "",
        sortKey: `${task.status === "done" ? 1 : 0}${task.dueDate ?? "9"}`,
        destination: { page: "tasks", taskId: task.id },
      }),
    ),
    ...(events.data ?? []).map(
      (event): Target => ({
        kind: "event",
        id: event.id,
        name: event.title,
        detail: formatLocalDate(event.date, today),
        sortKey: `${event.date < today ? 1 : 0}${event.date}`,
        destination: { page: "schedule", date: event.date, eventId: event.id },
      }),
    ),
    ...(exams.data ?? []).map(
      (exam): Target => ({
        kind: "exam",
        id: exam.id,
        name: exam.subject,
        detail: formatLocalDate(exam.date, today),
        sortKey: `${exam.date < today ? 1 : 0}${exam.date}`,
        destination: { page: "tasks", examId: exam.id },
      }),
    ),
  ];
}

/**
 * What the open document is linked to, with a way to add and remove links
 * and to go to each linked task, event or exam.
 */
export function DocumentLinks({
  data,
  workspaceId,
  documentId,
  autoTrash = false,
  onGo,
}: {
  data: AtlasData;
  workspaceId: string;
  documentId: string;
  /** Whether it goes to the trash once its linked events are over. */
  autoTrash?: boolean;
  /** Goes to a linked task, event or exam. */
  onGo?: (destination: Destination) => void;
}) {
  const links = useDocumentLinks(data, workspaceId);
  const { link, unlink } = useLinkActions(data, workspaceId);
  const organize = useOrganizeDocument(data, workspaceId);
  const events = useEvents(data, workspaceId);
  const autoTrashId = useId();
  const targets = useTargets(data, workspaceId);
  const [picking, setPicking] = useState(false);
  const mine = linksOfDocument(links.data ?? [], documentId);
  const linked = mine.flatMap((each) => {
    const target = targets.find(
      (candidate) =>
        candidate.kind === each.kind && candidate.id === each.targetId,
    );
    return target ? [target] : [];
  });
  const error = links.error ?? link.error ?? unlink.error ?? organize.error;
  const lastEvent = lastLinkedEvent(
    documentId,
    links.data ?? [],
    events.data ?? [],
  );

  return (
    <section aria-label="Linked to" className="mt-4">
      <div className="flex flex-wrap items-center gap-1.5">
        {linked.length > 0 && (
          <span className="mr-1 text-sm text-muted-foreground">Linked to</span>
        )}
        <ul aria-label="Links" className="contents">
          {linked.map((target) => {
            const Icon = ICONS[target.kind];
            return (
              <li
                key={`${target.kind}-${target.id}`}
                className="flex items-center rounded-full bg-foreground/6 text-sm"
              >
                <button
                  type="button"
                  aria-label={`Open ${target.name}`}
                  disabled={!onGo}
                  onClick={() => onGo?.(target.destination)}
                  className="flex min-w-0 items-center gap-1.5 rounded-full py-1 pr-1 pl-2.5 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 disabled:hover:no-underline"
                >
                  <Icon
                    aria-hidden="true"
                    strokeWidth={1.75}
                    className="size-3.5 shrink-0 text-muted-foreground"
                  />
                  <span className="max-w-48 truncate">{target.name}</span>
                </button>
                <button
                  type="button"
                  aria-label={`Unlink ${target.name}`}
                  disabled={unlink.isPending}
                  onClick={() =>
                    unlink.mutate({
                      documentId,
                      kind: target.kind,
                      targetId: target.id,
                    })
                  }
                  className="mr-1 rounded-full p-1 text-muted-foreground outline-none hover:bg-foreground/6 hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  <X aria-hidden="true" className="size-3" />
                </button>
              </li>
            );
          })}
        </ul>
        <Button
          variant="ghost"
          size="sm"
          className="text-muted-foreground"
          onClick={() => setPicking(true)}
        >
          {linked.length ? "Link…" : "Link to a task, event or exam…"}
        </Button>
      </div>
      {(lastEvent || autoTrash) && (
        <div className="mt-3 flex items-start gap-2 text-sm">
          <input
            id={autoTrashId}
            type="checkbox"
            checked={autoTrash}
            disabled={organize.isPending}
            onChange={(event) =>
              organize.mutate({
                id: documentId,
                autoTrash: event.target.checked,
              })
            }
            className="atlas-check mt-0.5"
          />
          <label htmlFor={autoTrashId} className="grid gap-0.5">
            <span>Move to the trash after its events are over</span>
            <span className="text-muted-foreground">
              {lastEvent
                ? `After ${lastEvent.title}, ${formatLocalDate(
                    lastEvent.date,
                    toLocalDate(new Date()),
                  )}. It can be restored for ${TRASH_RETENTION_DAYS} days.`
                : "It is not linked to any event, so it stays."}
            </span>
          </label>
        </div>
      )}
      {error && (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {error.message}
        </p>
      )}
      {picking && (
        <LinkPicker
          targets={targets}
          linked={mine}
          documentId={documentId}
          onPick={(target) =>
            link.mutate(
              { documentId, kind: target.kind, targetId: target.id },
              { onSuccess: () => setPicking(false) },
            )
          }
          onClose={() => setPicking(false)}
        />
      )}
    </section>
  );
}

function LinkPicker({
  targets,
  linked,
  documentId,
  onPick,
  onClose,
}: {
  targets: Target[];
  linked: DocumentLink[];
  documentId: string;
  onPick: (target: Target) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const words = query
    .toLocaleLowerCase(DISPLAY_LOCALE)
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .split(/\s+/)
    .filter(Boolean);
  const found = targets
    .filter(
      (target) =>
        !linked.some((each) =>
          sameLink(each, {
            documentId,
            kind: target.kind,
            targetId: target.id,
          }),
        ),
    )
    .filter((target) => {
      const name = target.name
        .toLocaleLowerCase(DISPLAY_LOCALE)
        .normalize("NFD")
        .replace(/\p{Diacritic}/gu, "");
      return words.every((word) => name.includes(word));
    })
    .sort((a, b) => a.sortKey.localeCompare(b.sortKey));

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Link to</DialogTitle>
          <DialogDescription>
            The document will show on what you pick.
          </DialogDescription>
        </DialogHeader>
        <Input
          type="search"
          aria-label="Find a task, event or exam"
          placeholder="Find a task, event or exam"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <div className="max-h-80 overflow-y-auto">
          {found.length === 0 && (
            <p className="py-6 text-center text-sm text-muted-foreground">
              {targets.length === 0
                ? "There are no tasks, events or exams yet."
                : "Nothing matches that."}
            </p>
          )}
          {(["task", "event", "exam"] as const).map((kind) => {
            const group = found.filter((target) => target.kind === kind);
            if (group.length === 0) return null;
            const Icon = ICONS[kind];
            return (
              <div key={kind} className="mt-2 first:mt-0">
                <p className="px-2 pb-1 text-xs text-muted-foreground">
                  {KIND_LABELS[kind]}
                </p>
                <ul aria-label={KIND_LABELS[kind]}>
                  {group.map((target) => (
                    <li key={target.id}>
                      <button
                        type="button"
                        aria-label={`Link to ${target.name}`}
                        onClick={() => onPick(target)}
                        className="flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left text-sm outline-none hover:bg-foreground/6 focus-visible:ring-3 focus-visible:ring-ring/50"
                      >
                        <Icon
                          aria-hidden="true"
                          strokeWidth={1.75}
                          className="size-4 shrink-0 text-muted-foreground"
                        />
                        <span className="min-w-0 flex-1 truncate">
                          {target.name}
                        </span>
                        <span className="shrink-0 text-xs text-muted-foreground">
                          {target.detail}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      </DialogContent>
    </Dialog>
  );
}
