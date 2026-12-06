import type { AssistantEngine, Timetable, TimetableEntry } from "@atlas/core";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import {
  createFakeData,
  eventNamed,
  examNamed,
  renderApp,
  taskNamed,
} from "@/test/fakes";

// Pin the clock: Friday 13 November 2026, 11:30.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 10, 13, 11, 30));
});
afterEach(() => {
  vi.useRealTimers();
});

const semester: Timetable = {
  id: "semester",
  name: "Semester 1",
  days: [1, 2, 3, 4, 5],
  startHour: 8,
  endHour: 20,
};
const lecture: TimetableEntry = {
  id: "lecture",
  timetableId: "semester",
  title: "Networks",
  day: 5,
  startMinute: 720,
  endMinute: 780,
  location: "",
  color: "blue",
};

async function openPlan(seed: Parameters<typeof createFakeData>[0] = {}) {
  const data = createFakeData(seed);
  renderApp(data);
  fireEvent.click(await screen.findByRole("button", { name: "Schedule" }));
  await screen.findByRole("heading", { name: "Today" });
  return data;
}

function rowsIn(name: string) {
  const list = screen.queryByRole("list", { name });
  return list
    ? within(list)
        .queryAllByRole("listitem")
        .map((item) => item.textContent)
    : [];
}

test("Schedule opens on today's plan, with what needs time beside it", async () => {
  await openPlan({
    tasks: [
      taskNamed("Essay", { dueDate: "2026-11-13" }),
      taskNamed("Library book", { dueDate: "2026-11-12" }),
      taskNamed("Someday"),
    ],
    exams: [
      examNamed("Statistics", "2026-11-16"),
      examNamed("Far away", "2026-12-20"),
    ],
  });

  expect(
    (screen.getByRole("radio", { name: "Plan" }) as HTMLInputElement).checked,
  ).toBe(true);
  await waitFor(() =>
    expect(rowsIn("Tasks to plan")).toEqual([
      "Library bookDue yesterdayBlock time",
      "EssayDue todayBlock time",
    ]),
  );
  expect(rowsIn("Exams to study for")).toEqual([
    "StatisticsIn 3 daysBlock time",
  ]);
});

test("blocking time for a task puts an hour in the first free gap, linked to it", async () => {
  const data = await openPlan({
    timetables: [semester],
    entries: [lecture],
    tasks: [taskNamed("Essay", { id: "essay", dueDate: "2026-11-13" })],
  });

  fireEvent.click(
    await screen.findByRole("button", { name: "Block time for Essay" }),
  );

  // From 11:45 an hour would run into the 12:00 lecture, so it goes after.
  await waitFor(() =>
    expect(rowsIn("Tasks to plan")).toEqual(["EssayDue todayPlanned 13:00"]),
  );
  const [block] = await data.listEvents("workspace-1");
  expect(block).toMatchObject({
    title: "Essay",
    date: "2026-11-13",
    startMinute: 780,
    endMinute: 840,
    taskId: "essay",
  });
  expect(
    screen.getByText("2 h scheduled · 1 block", { exact: false }),
  ).toBeDefined();
});

test("a planned task is ticked off from the plan", async () => {
  await openPlan({
    tasks: [taskNamed("Essay", { id: "essay", dueDate: "2026-11-13" })],
    events: [eventNamed("Essay", "2026-11-13", 840, 900, { taskId: "essay" })],
  });

  fireEvent.click(
    await screen.findByRole("checkbox", { name: "Mark Essay as done" }),
  );

  await waitFor(() =>
    expect(
      (
        screen.getByRole("checkbox", {
          name: "Mark Essay as not done",
        }) as HTMLInputElement
      ).checked,
    ).toBe(true),
  );
});

test("an exam gets a study block", async () => {
  const data = await openPlan({
    exams: [examNamed("Statistics", "2026-11-16")],
  });

  fireEvent.click(
    await screen.findByRole("button", { name: "Block time for Statistics" }),
  );

  await waitFor(async () =>
    expect(await data.listEvents("workspace-1")).toMatchObject([
      { title: "Study: Statistics", examId: "Statistics", color: "violet" },
    ]),
  );
});

test("the plan steps from day to day", async () => {
  await openPlan();

  fireEvent.click(screen.getByRole("button", { name: "Next day" }));
  expect(
    screen.getByRole("heading", { name: "Saturday 14 November" }),
  ).toBeDefined();
  fireEvent.click(screen.getByRole("button", { name: "Today" }));
  expect(screen.getByRole("heading", { name: "Today" })).toBeDefined();
});

test("a block is dragged to a new time, and its bottom edge to a new length", async () => {
  const data = await openPlan({
    events: [eventNamed("Reading", "2026-11-13", 840, 900, { id: "r" })],
  });
  const block = await screen.findByRole("button", {
    name: "Reading, 14:00 to 15:00",
  });

  // Down one hour: 48 pixels is an hour.
  fireEvent.pointerDown(block, { button: 0, clientX: 10, clientY: 100 });
  fireEvent.pointerMove(window, { clientX: 10, clientY: 148 });
  fireEvent.pointerUp(window);
  fireEvent.click(block);

  await waitFor(async () =>
    expect((await data.listEvents("workspace-1"))[0]).toMatchObject({
      startMinute: 900,
      endMinute: 960,
    }),
  );
  // Dragging is not a click: no dialog opened.
  expect(screen.queryByRole("dialog")).toBeNull();

  const moved = await screen.findByRole("button", {
    name: "Reading, 15:00 to 16:00",
  });
  const edge = moved.parentElement?.querySelector(".cursor-ns-resize");
  if (!edge) throw new Error("no resize edge");
  fireEvent.pointerDown(edge, { button: 0, clientX: 10, clientY: 200 });
  fireEvent.pointerMove(window, { clientX: 10, clientY: 224 });
  fireEvent.pointerUp(window);

  await waitFor(async () =>
    expect((await data.listEvents("workspace-1"))[0]).toMatchObject({
      startMinute: 900,
      endMinute: 990,
    }),
  );
});

test("Plan my day asks Atlas to plan the day shown", async () => {
  const asked: string[] = [];
  const engine: AssistantEngine = {
    async reply(conversation, { onText }) {
      asked.push(conversation.at(-1)?.text ?? "");
      onText("Here is a plan.");
    },
  };
  renderApp(createFakeData(), engine);
  fireEvent.click(await screen.findByRole("button", { name: "Schedule" }));

  fireEvent.click(await screen.findByRole("button", { name: "Plan my day" }));

  const atlas = within(await screen.findByRole("dialog", { name: "Atlas" }));
  await waitFor(() =>
    expect(asked).toEqual(["Plan my day: today, Friday 13 November."]),
  );
  expect(await atlas.findByText("Here is a plan.")).toBeDefined();
});
