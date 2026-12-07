import {
  type CalendarEvent,
  describeView,
  layoutDay,
  minutesOfDay,
  minutesToTime,
  type ScheduleDay,
  weekdayName,
} from "@atlas/core";
import { useEffect, useRef, useState } from "react";
import { ENTRY_COLORS } from "@/features/timetable/entry-colors";
import { cn } from "@/lib/utils";
import { DayChip, spokenTimes } from "./day-items";

const HOUR_HEIGHT = 48;
/** Dragging moves and resizes in steps of this many minutes. */
const SNAP = 15;

/** Where a dragged event would go: its date and times. */
export interface EventMove {
  date: string;
  startMinute: number;
  endMinute: number;
}

interface Drag {
  event: CalendarEvent;
  mode: "move" | "resize";
  /** Where the pointer went down, and the event's place then. */
  x: number;
  y: number;
  from: EventMove;
  /** Where it would go now. */
  to: EventMove;
  moved: boolean;
}

interface TimeGridProps {
  /** One column per day: one for the day view, seven for the week. */
  days: ScheduleDay[];
  hours: { startHour: number; endHour: number };
  now: Date;
  /** Leave out where the day is already the whole view. */
  onOpenDay?: (date: string) => void;
  onAddAt: (date: string, hour: number) => void;
  onOpenEvent: (event: CalendarEvent) => void;
  /**
   * Moves or resizes a timed event that was dragged. Left out, events
   * cannot be dragged.
   */
  onMoveEvent?: (event: CalendarEvent, to: EventMove) => void;
}

/** Days as columns and hours as rows, with everything timed placed by time. */
export function TimeGrid({
  days,
  hours: { startHour, endHour },
  now,
  onOpenDay,
  onAddAt,
  onOpenEvent,
  onMoveEvent,
}: TimeGridProps) {
  const [drag, setDrag] = useState<Drag>();
  // A drag ends with a click on the event; that click must not open it.
  const dragged = useRef(false);

  useEffect(() => {
    if (!drag) return;
    const current = drag;
    function move(pointer: PointerEvent) {
      const dx = pointer.clientX - current.x;
      const dy = pointer.clientY - current.y;
      const delta = Math.round(((dy / HOUR_HEIGHT) * 60) / SNAP) * SNAP;
      const length = current.from.endMinute - current.from.startMinute;
      let to: EventMove;
      if (current.mode === "resize") {
        to = {
          ...current.from,
          endMinute: Math.min(
            1440,
            Math.max(
              current.from.startMinute + SNAP,
              current.from.endMinute + delta,
            ),
          ),
        };
      } else {
        const startMinute = Math.min(
          1440 - length,
          Math.max(0, current.from.startMinute + delta),
        );
        // The day under the pointer, in a week.
        const column = (
          document.elementsFromPoint?.(pointer.clientX, pointer.clientY) ?? []
        ).find(
          (element) => element instanceof HTMLElement && element.dataset.date,
        );
        const date =
          (column instanceof HTMLElement && column.dataset.date) ||
          current.from.date;
        to = { date, startMinute, endMinute: startMinute + length };
      }
      setDrag({
        ...current,
        to,
        moved: current.moved || Math.abs(dx) > 4 || Math.abs(dy) > 4,
      });
    }
    function end() {
      if (current.moved) {
        dragged.current = true;
        const { to, from } = current;
        if (
          to.date !== from.date ||
          to.startMinute !== from.startMinute ||
          to.endMinute !== from.endMinute
        ) {
          onMoveEvent?.(current.event, to);
        }
      }
      setDrag(undefined);
    }
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end, { once: true });
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
    };
  }, [drag, onMoveEvent]);

  function startDrag(
    pointer: React.PointerEvent,
    event: CalendarEvent,
    mode: Drag["mode"],
  ) {
    if (!onMoveEvent || pointer.button !== 0 || event.startMinute === null) {
      return;
    }
    if (mode === "resize") pointer.stopPropagation();
    const from = {
      date: event.date,
      startMinute: event.startMinute,
      endMinute: event.endMinute ?? event.startMinute + 60,
    };
    dragged.current = false;
    setDrag({
      event,
      mode,
      x: pointer.clientX,
      y: pointer.clientY,
      from,
      to: from,
      moved: false,
    });
  }
  const firstMinute = startHour * 60;
  const lastMinute = endHour * 60;
  const hours = Array.from(
    { length: endHour - startHour },
    (_, index) => startHour + index,
  );
  const height = hours.length * HOUR_HEIGHT;
  const offset = (minute: number) =>
    ((minute - firstMinute) / 60) * HOUR_HEIGHT;
  const nowMinute = minutesOfDay(now);
  const hasAllDay = days.some((day) => day.allDay.length > 0);

  return (
    <div className="overflow-x-auto">
      <div
        className={cn("grid", days.length > 1 && "min-w-[40rem]")}
        style={{
          gridTemplateColumns: `3.5rem repeat(${days.length}, minmax(0, 1fr))`,
        }}
      >
        <div />
        {days.map((day) => {
          const name = describeView("day", day.date);
          const label = (
            <>
              <span className="text-xs text-muted-foreground">
                {weekdayName(day.weekday, "short")}
              </span>
              <span
                className={cn(
                  "flex size-7 items-center justify-center rounded-full text-sm tabular-nums",
                  day.isToday && "bg-signal font-medium text-white",
                )}
              >
                {Number(day.date.slice(8))}
              </span>
            </>
          );
          return (
            <div key={day.date} className="flex justify-center pb-2">
              {onOpenDay ? (
                <button
                  type="button"
                  aria-label={`Open ${name}`}
                  aria-current={day.isToday ? "date" : undefined}
                  onClick={() => onOpenDay(day.date)}
                  className="flex flex-col items-center gap-0.5 rounded-lg px-2 py-1 outline-none transition-colors hover:bg-foreground/6 focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  {label}
                </button>
              ) : (
                <div className="flex flex-col items-center gap-0.5 py-1">
                  {label}
                </div>
              )}
            </div>
          );
        })}

        {hasAllDay && (
          <>
            <div className="pt-1.5 pr-2 text-right text-xs text-muted-foreground">
              All day
            </div>
            {days.map((day) => (
              <ul
                key={day.date}
                aria-label={`All day, ${describeView("day", day.date)}`}
                className="grid min-w-0 content-start gap-0.5 border-l border-border px-0.5 py-1 last:border-r"
              >
                {day.allDay.map((item) => (
                  <li key={`${item.kind}-${item.id}`} className="min-w-0">
                    <DayChip item={item} onOpenEvent={onOpenEvent} />
                  </li>
                ))}
              </ul>
            ))}
          </>
        )}

        <div className="relative" style={{ height }}>
          {[...hours, endHour].map((hour) => (
            <span
              key={hour}
              className="absolute right-2 -translate-y-1/2 text-xs text-muted-foreground tabular-nums"
              style={{ top: offset(hour * 60) }}
            >
              {minutesToTime(hour * 60)}
            </span>
          ))}
        </div>

        {days.map((day) => {
          const name = describeView("day", day.date);
          return (
            <div
              key={day.date}
              data-date={day.date}
              className={cn(
                "relative border-b border-l border-border last:border-r",
                drag?.moved && "select-none",
              )}
              style={{ height }}
            >
              {hours.map((hour) => (
                <button
                  key={hour}
                  type="button"
                  aria-label={`Add an event on ${name} at ${minutesToTime(hour * 60)}`}
                  onClick={() => onAddAt(day.date, hour)}
                  className="absolute inset-x-0 border-t border-border outline-none hover:bg-foreground/4 focus-visible:bg-foreground/6 focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:ring-inset"
                  style={{ top: offset(hour * 60), height: HOUR_HEIGHT }}
                />
              ))}

              {/* Lets clicks through to the hour behind, except on an item. */}
              <ul
                aria-label={name}
                className="pointer-events-none absolute inset-0"
              >
                {layoutDay(day.timed).map(({ entry: item, lane, lanes }) => {
                  // Clip what runs past the hours the grid shows.
                  const top = offset(Math.max(item.startMinute, firstMinute));
                  const bottom = offset(Math.min(item.endMinute, lastMinute));
                  const content = (
                    <>
                      {/* A solid edge in the block's colour reads at a glance. */}
                      <span
                        aria-hidden="true"
                        className={cn(
                          "absolute inset-y-1 left-1 w-[3px] rounded-full",
                          ENTRY_COLORS[item.color].swatch,
                        )}
                      />
                      <span className="block truncate font-medium">
                        {item.title}
                      </span>
                      <span className="block truncate tabular-nums opacity-75">
                        {minutesToTime(item.startMinute)}–
                        {minutesToTime(item.endMinute)}
                      </span>
                      {item.location && (
                        <span className="block truncate opacity-75">
                          {item.location}
                        </span>
                      )}
                    </>
                  );
                  const block = cn(
                    "relative flex h-full w-full flex-col justify-start overflow-hidden rounded-md border py-1 pr-1.5 pl-3 text-left text-xs transition-[background-color,box-shadow] duration-(--motion-fast)",
                    ENTRY_COLORS[item.color].block,
                  );
                  const isDragged =
                    drag?.moved &&
                    item.kind === "event" &&
                    drag.event.id === item.event.id &&
                    drag.from.date === day.date;
                  return (
                    <li
                      key={`${item.kind}-${item.id}`}
                      className={cn(
                        "pointer-events-auto absolute",
                        isDragged && "opacity-35",
                      )}
                      style={{
                        top: top + 1,
                        height: bottom - top - 2,
                        left: `calc(${(lane / lanes) * 100}% + 2px)`,
                        width: `calc(${100 / lanes}% - 4px)`,
                      }}
                    >
                      {item.kind === "event" ? (
                        <button
                          type="button"
                          aria-label={`${item.title}, ${spokenTimes(item)}`}
                          onPointerDown={(pointer) =>
                            startDrag(pointer, item.event, "move")
                          }
                          onClick={() => {
                            if (dragged.current) {
                              dragged.current = false;
                              return;
                            }
                            onOpenEvent(item.event);
                          }}
                          className={cn(
                            block,
                            "outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50",
                            onMoveEvent && "touch-none",
                          )}
                        >
                          {content}
                        </button>
                      ) : (
                        // From the weekly timetable or an outside calendar:
                        // shown here, changed where it lives.
                        <div
                          className={cn(block, "border-dashed")}
                          title={
                            item.kind === "entry"
                              ? `From the timetable “${item.timetableName}”`
                              : `From the calendar “${item.calendarName}”`
                          }
                        >
                          {content}
                        </div>
                      )}
                      {item.kind === "event" && onMoveEvent && (
                        // Dragging the bottom edge changes when it ends.
                        <span
                          aria-hidden="true"
                          onPointerDown={(pointer) =>
                            startDrag(pointer, item.event, "resize")
                          }
                          className="absolute inset-x-1 bottom-0 h-2 cursor-ns-resize touch-none"
                        />
                      )}
                    </li>
                  );
                })}
              </ul>

              {drag?.moved && drag.to.date === day.date && (
                // Where the dragged event would land.
                <div
                  aria-hidden="true"
                  className={cn(
                    "pointer-events-none absolute inset-x-0.5 z-[2] flex flex-col overflow-hidden rounded-md border px-1.5 py-1 text-xs shadow-card",
                    ENTRY_COLORS[drag.event.color].block,
                  )}
                  style={{
                    top: offset(Math.max(drag.to.startMinute, firstMinute)) + 1,
                    height:
                      offset(Math.min(drag.to.endMinute, lastMinute)) -
                      offset(Math.max(drag.to.startMinute, firstMinute)) -
                      2,
                  }}
                >
                  <span className="truncate font-medium">
                    {drag.event.title}
                  </span>
                  <span className="tabular-nums opacity-75">
                    {minutesToTime(drag.to.startMinute)}–
                    {minutesToTime(drag.to.endMinute)}
                  </span>
                </div>
              )}

              {day.isToday &&
                nowMinute >= firstMinute &&
                nowMinute <= lastMinute && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 z-[1] h-0.5 -translate-y-1/2 bg-signal"
                    style={{ top: offset(nowMinute) }}
                  >
                    <span className="absolute top-1/2 -left-1 size-2 -translate-y-1/2 rounded-full bg-signal" />
                  </div>
                )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
