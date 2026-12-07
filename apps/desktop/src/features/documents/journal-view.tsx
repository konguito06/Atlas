import {
  type AtlasData,
  addDays,
  createEmptyDocument,
  describeView,
  formatLocalDate,
  JOURNAL_MOODS,
  type JournalMood,
  journalPreview,
  MOOD_LABELS,
  toLocalDate,
  useJournal,
  useJournalEntry,
  useSaveJournalEntry,
} from "@atlas/core";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useNow } from "@/lib/use-now";
import { cn } from "@/lib/utils";
import { DocumentEditor } from "./editor/document-editor";

/** How many earlier entries are listed below the open one. */
const EARLIER = 30;

/**
 * The daily journal: one entry a day, written like a note, with how the day
 * felt. Today opens first; earlier days are listed below and in search.
 */
export function JournalView({
  data,
  workspaceId,
  initialDate,
}: {
  data: AtlasData;
  workspaceId: string;
  /** The day to open first, when arriving from search. */
  initialDate?: string;
}) {
  const today = toLocalDate(useNow(60_000));
  const [date, setDate] = useState(initialDate ?? today);
  const entry = useJournalEntry(data, workspaceId, date);
  const journal = useJournal(data, workspaceId);
  const save = useSaveJournalEntry(data, workspaceId);
  const mood = entry.data?.mood ?? null;
  const earlier = (journal.data ?? [])
    .filter((each) => each.date !== date)
    .slice(0, EARLIER);
  const error = entry.error ?? journal.error ?? save.error;

  function chooseMood(choice: JournalMood) {
    save.mutate({ date, mood: choice === mood ? null : choice });
  }

  return (
    <div>
      <div className="flex flex-wrap items-end gap-2">
        <div className="mr-auto">
          <p className="text-sm text-muted-foreground">Journal</p>
          <h1 className="font-heading text-4xl tracking-tight">
            {date === today ? "Today" : describeView("day", date)}
          </h1>
        </div>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Previous day"
          onClick={() => setDate(addDays(date, -1))}
        >
          <ChevronLeft />
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={date === today}
          onClick={() => setDate(today)}
        >
          Today
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Next day"
          disabled={date >= today}
          onClick={() => setDate(addDays(date, 1))}
        >
          <ChevronRight />
        </Button>
      </div>

      <fieldset className="mt-6 flex flex-wrap items-center gap-1.5">
        <legend className="sr-only">How the day felt</legend>
        <span aria-hidden="true" className="mr-2 text-sm text-muted-foreground">
          How was it?
        </span>
        {JOURNAL_MOODS.map((choice) => (
          <button
            key={choice}
            type="button"
            aria-pressed={mood === choice}
            disabled={entry.isPending || save.isPending}
            onClick={() => chooseMood(choice)}
            className={cn(
              "h-7 rounded-full border px-3 text-sm outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50",
              mood === choice
                ? "border-transparent bg-accent font-medium text-accent-foreground"
                : "border-border text-muted-foreground hover:bg-foreground/6",
            )}
          >
            {MOOD_LABELS[choice]}
          </button>
        ))}
      </fieldset>

      {error && (
        <p role="alert" className="mt-3 text-sm text-destructive">
          {error.message}
        </p>
      )}

      <div className="mt-6 border-t border-border pt-6">
        {entry.isSuccess && (
          <DocumentEditor
            key={date}
            initial={entry.data?.content ?? createEmptyDocument()}
            onSave={(content) => save.mutateAsync({ date, content })}
          />
        )}
      </div>

      {earlier.length > 0 && (
        <div className="mt-12">
          <h2 className="font-heading text-xl">Earlier</h2>
          <ul
            aria-label="Earlier entries"
            className="mt-2 divide-y divide-border"
          >
            {earlier.map((each) => (
              <li key={each.date}>
                <button
                  type="button"
                  onClick={() => setDate(each.date)}
                  className="flex w-full items-baseline gap-4 rounded-sm py-3 text-left text-sm outline-none hover:bg-foreground/4 focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  <span className="w-24 shrink-0 font-medium tabular-nums">
                    {formatLocalDate(each.date, today)}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-muted-foreground">
                    {journalPreview(each.text) || "No words"}
                  </span>
                  {each.mood && (
                    <span className="shrink-0 text-muted-foreground">
                      {MOOD_LABELS[each.mood]}
                    </span>
                  )}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
