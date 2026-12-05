import { expect, test } from "vitest";
import {
  documentsDueForTrash,
  eventHasEnded,
  lastLinkedEvent,
} from "./auto-trash";
import type { DocumentSummary } from "./data";
import type { CalendarEvent } from "./events";
import type { DocumentLink } from "./links";

// Friday 13 November 2026, 11:30 where the person is.
const now = new Date(2026, 10, 13, 11, 30);

const event = (
  id: string,
  date: string,
  startMinute: number | null = null,
  endMinute: number | null = null,
): CalendarEvent => ({
  id,
  title: id,
  date,
  startMinute,
  endMinute,
  location: "",
  notes: "",
  color: "blue",
  createdAt: "2026-11-01T10:00:00.000Z",
});

const doc = (id: string, autoTrash = true): DocumentSummary => ({
  id,
  title: id,
  type: "text",
  favorite: false,
  folderId: null,
  createdAt: "2026-11-01T10:00:00.000Z",
  updatedAt: "2026-11-01T10:00:00.000Z",
  ...(autoTrash ? { autoTrash: true as const } : {}),
});

const link = (
  documentId: string,
  kind: DocumentLink["kind"],
  targetId: string,
): DocumentLink => ({ documentId, kind, targetId });

test("an event is over once its end time has passed, or its whole day for an all-day one", () => {
  expect(eventHasEnded(event("a", "2026-11-12"), now)).toBe(true);
  expect(eventHasEnded(event("b", "2026-11-13", 540, 690), now)).toBe(true);
  expect(eventHasEnded(event("c", "2026-11-13", 600, 720), now)).toBe(false);
  expect(eventHasEnded(event("d", "2026-11-13"), now)).toBe(false);
  expect(eventHasEnded(event("e", "2026-11-14", 0, 60), now)).toBe(false);
});

test("the last linked event is the one that ends latest", () => {
  const events = [
    event("early", "2026-11-13", 540, 600),
    event("allday", "2026-11-13"),
    event("other", "2026-11-20"),
  ];
  const links = [link("d", "event", "early"), link("d", "event", "allday")];

  expect(lastLinkedEvent("d", links, events)?.id).toBe("allday");
});

test("a document goes only when it is set to, and every linked event is over", () => {
  const events = [
    event("past", "2026-11-10"),
    event("later", "2026-11-13", 600, 720),
  ];
  const links = [
    link("done", "event", "past"),
    link("waiting", "event", "past"),
    link("waiting", "event", "later"),
    link("off", "event", "past"),
    link("exam-only", "exam", "x"),
  ];

  expect(
    documentsDueForTrash(
      [
        doc("done"),
        doc("waiting"),
        doc("off", false),
        doc("exam-only"),
        doc("none"),
      ],
      links,
      events,
      now,
    ),
  ).toEqual(["done"]);
});

test("a repeating event counts as over after its last occurrence, and never if it goes on forever", () => {
  const series = {
    ...event("series", "2026-11-02", 540, 600),
    repeat: {
      frequency: "weekly" as const,
      interval: 1,
      weekdays: [],
      until: "2026-11-16",
      skipped: [],
    },
  };
  const forever = {
    ...series,
    id: "forever",
    repeat: { ...series.repeat, until: null },
  };
  const links = [
    link("ends", "event", "series"),
    link("never", "event", "forever"),
  ];

  expect(
    documentsDueForTrash(
      [doc("ends"), doc("never")],
      links,
      [series, forever],
      now,
    ),
  ).toEqual([]);
  expect(
    documentsDueForTrash(
      [doc("ends"), doc("never")],
      links,
      [series, forever],
      new Date(2026, 10, 16, 10, 30),
    ),
  ).toEqual(["ends"]);
});
