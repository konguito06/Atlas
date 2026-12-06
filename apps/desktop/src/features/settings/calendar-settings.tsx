import {
  type AtlasData,
  type CalendarAccess,
  type CalendarFeed,
  formatLocalDate,
  minutesToTime,
  TIMETABLE_COLORS,
  type TimetableColor,
  toLocalDate,
  useAddCalendarFeed,
  useCalendarFeeds,
  useRefreshCalendars,
  useRemoveCalendarFeed,
  validateCalendarFeed,
} from "@atlas/core";
import { RefreshCw } from "lucide-react";
import { type FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { ENTRY_COLORS } from "@/features/timetable/entry-colors";
import { cn } from "@/lib/utils";

/** "Updated 14:05", or the date as well when it was not today. */
function describeSync(feed: CalendarFeed): string {
  if (!feed.syncedAt) return "Not downloaded yet";
  const at = new Date(feed.syncedAt);
  const today = toLocalDate(new Date());
  const time = minutesToTime(at.getHours() * 60 + at.getMinutes());
  const date = toLocalDate(at);
  return date === today
    ? `Updated ${time}`
    : `Updated ${formatLocalDate(date, today)}, ${time}`;
}

/**
 * Outside calendars (decision 0011): each one's iCal link, shown read-only
 * in Schedule and to the assistant, downloaded every half hour.
 */
export function CalendarSettings({
  data,
  workspaceId,
  access,
}: {
  data: AtlasData;
  workspaceId: string;
  access: CalendarAccess;
}) {
  const feeds = useCalendarFeeds(data, workspaceId);
  const add = useAddCalendarFeed(data, workspaceId, access);
  const remove = useRemoveCalendarFeed(data, workspaceId);
  const refresh = useRefreshCalendars(data, workspaceId, access);
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [color, setColor] = useState<TimetableColor>("rose");
  const [formError, setFormError] = useState<string>();
  const list = feeds.data ?? [];
  const error =
    formError ??
    add.error?.message ??
    remove.error?.message ??
    feeds.error?.message;

  function handleAdd(event: FormEvent) {
    event.preventDefault();
    const draft = validateCalendarFeed({ name, url, color });
    if (!draft.ok) return setFormError(draft.message);
    setFormError(undefined);
    add.mutate(draft.value, {
      onSuccess: () => {
        setName("");
        setUrl("");
      },
    });
  }

  return (
    <section aria-label="Calendars" className="mt-12">
      <div className="flex items-baseline justify-between gap-6">
        <h2 className="font-heading text-xl">Calendars</h2>
        {list.length > 0 && (
          <Button
            variant="ghost"
            size="sm"
            disabled={refresh.isPending}
            onClick={() => refresh.mutate()}
          >
            <RefreshCw
              data-icon="inline-start"
              className={cn(refresh.isPending && "animate-spin")}
            />
            {refresh.isPending ? "Refreshing…" : "Refresh now"}
          </Button>
        )}
      </div>
      <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted-foreground">
        Show your Google or iCloud calendars in Schedule, read-only. Paste each
        calendar's private iCal link: in Google Calendar, Settings, then the
        calendar, then “Secret address in iCal format”; in iCloud, share the
        calendar as a public calendar and copy its link. They are downloaded
        every 30 minutes while ATLAS is open. Anyone with a link can see that
        calendar, so ATLAS keeps it only on this Mac.
      </p>

      <div className="mt-5 border-y border-border">
        {list.length > 0 && (
          <ul aria-label="Your calendars" className="divide-y divide-border">
            {list.map((feed) => (
              <li
                key={feed.id}
                className="flex items-center justify-between gap-6 py-3"
              >
                <div className="flex min-w-0 items-start gap-3">
                  <span
                    aria-hidden="true"
                    className={cn(
                      "mt-1.5 size-2.5 shrink-0 rounded-full",
                      ENTRY_COLORS[feed.color].swatch,
                    )}
                  />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{feed.name}</p>
                    <p className="text-sm text-muted-foreground">
                      {feed.events.length}{" "}
                      {feed.events.length === 1 ? "date" : "dates"} ·{" "}
                      {describeSync(feed)}
                    </p>
                    {feed.error && (
                      <p className="text-sm text-destructive">{feed.error}</p>
                    )}
                  </div>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  aria-label={`Remove ${feed.name}`}
                  disabled={remove.isPending}
                  onClick={() => remove.mutate(feed.id)}
                >
                  Remove
                </Button>
              </li>
            ))}
          </ul>
        )}

        <form
          onSubmit={handleAdd}
          aria-label="Add a calendar"
          className={cn(
            "grid gap-2 py-5",
            list.length > 0 && "border-t border-border",
          )}
        >
          <div className="grid grid-cols-[1fr_8rem] gap-2">
            <div className="grid gap-1.5">
              <label htmlFor="calendar-name" className="text-sm font-medium">
                Name
              </label>
              <Input
                id="calendar-name"
                value={name}
                placeholder="Google, University…"
                onChange={(event) => setName(event.target.value)}
              />
            </div>
            <div className="grid gap-1.5">
              <label htmlFor="calendar-color" className="text-sm font-medium">
                Colour
              </label>
              <NativeSelect
                id="calendar-color"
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
          </div>
          <label htmlFor="calendar-url" className="text-sm font-medium">
            iCal link
          </label>
          <div className="flex gap-2">
            <Input
              id="calendar-url"
              type="password"
              value={url}
              autoComplete="off"
              spellCheck={false}
              placeholder="https://calendar.google.com/calendar/ical/…/basic.ics"
              onChange={(event) => setUrl(event.target.value)}
            />
            <Button
              type="submit"
              disabled={!name.trim() || !url.trim() || add.isPending}
            >
              {add.isPending ? "Adding…" : "Add calendar"}
            </Button>
          </div>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
        </form>
      </div>
    </section>
  );
}
