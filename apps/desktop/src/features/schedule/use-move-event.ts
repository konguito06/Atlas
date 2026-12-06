import {
  type AtlasData,
  type CalendarEvent,
  useCreateEvent,
  useEvents,
  useUpdateEvent,
} from "@atlas/core";
import { useState } from "react";
import type { EventMove } from "./time-grid";

/**
 * Saves an event that was dragged to a new time or day. Dragging one date
 * of a repeating event moves that date only: it leaves the series as an
 * event of its own, as "This event" does in its dialog.
 */
export function useMoveEvent(data: AtlasData, workspaceId: string) {
  const events = useEvents(data, workspaceId);
  const create = useCreateEvent(data, workspaceId);
  const update = useUpdateEvent(data, workspaceId);
  const [error, setError] = useState<Error>();

  async function move(occurrence: CalendarEvent, to: EventMove) {
    const series =
      events.data?.find((event) => event.id === occurrence.id) ?? occurrence;
    setError(undefined);
    try {
      if (series.repeat) {
        await update.mutateAsync({
          ...series,
          repeat: {
            ...series.repeat,
            skipped: [...series.repeat.skipped, occurrence.date],
          },
        });
        const { id: _id, createdAt: _createdAt, ...draft } = series;
        await create.mutateAsync({
          ...draft,
          id: crypto.randomUUID(),
          ...to,
          repeat: null,
        });
      } else {
        await update.mutateAsync({ ...series, ...to });
      }
    } catch (cause) {
      setError(
        cause instanceof Error ? cause : new Error("Could not move the event."),
      );
    }
  }

  return { move, error };
}
