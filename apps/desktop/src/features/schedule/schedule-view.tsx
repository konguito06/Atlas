import type { AtlasData } from "@atlas/core";
import { useState } from "react";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { TimetableView } from "@/features/timetable/timetable-view";
import { CalendarView } from "./calendar-view";
import { PlanView } from "./plan-view";
import { ReviewView } from "./review-view";

const AREAS = [
  { value: "plan", label: "Plan" },
  { value: "calendar", label: "Calendar" },
  { value: "timetable", label: "Timetable" },
  { value: "review", label: "Review" },
] as const;
export type ScheduleArea = (typeof AREAS)[number]["value"];

/**
 * The Schedule section. The plan is one day as a timeline to work through;
 * the calendar shows everything by date; the timetable is where the weekly
 * routine it repeats is set up; the review looks back at a week.
 */
export function ScheduleView({
  data,
  workspaceId,
  initialArea,
  initialDate,
  initialEventId,
  onOpenDocument,
  onAskAtlas,
}: {
  data: AtlasData;
  workspaceId: string;
  /** The area to show first, when arriving from a link to it. */
  initialArea?: ScheduleArea;
  /** A date to show, and an event to open, when arriving from search. */
  initialDate?: string;
  initialEventId?: string;
  /** Opens a linked document in Documents. */
  onOpenDocument?: (documentId: string) => void;
  /** Opens Atlas with a request, such as planning the day. */
  onAskAtlas?: (request: string) => void;
}) {
  // A date or an event to show belongs to the calendar; otherwise the day's
  // plan comes first.
  const [area, setArea] = useState<ScheduleArea>(
    initialArea ?? (initialDate || initialEventId ? "calendar" : "plan"),
  );

  return (
    <>
      <div className="mx-auto w-full max-w-5xl px-12 pt-14">
        <SegmentedControl
          label="Show"
          value={area}
          options={AREAS}
          onChange={setArea}
        />
      </div>
      {area === "plan" && (
        <PlanView
          data={data}
          workspaceId={workspaceId}
          onOpenDocument={onOpenDocument}
          onAskAtlas={onAskAtlas}
        />
      )}
      {area === "calendar" && (
        <CalendarView
          data={data}
          workspaceId={workspaceId}
          initialDate={initialDate}
          initialEventId={initialEventId}
          onOpenDocument={onOpenDocument}
        />
      )}
      {area === "timetable" && (
        <TimetableView data={data} workspaceId={workspaceId} />
      )}
      {area === "review" && (
        <ReviewView
          data={data}
          workspaceId={workspaceId}
          onAskAtlas={onAskAtlas}
        />
      )}
    </>
  );
}
