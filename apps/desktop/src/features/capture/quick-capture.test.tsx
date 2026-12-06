import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createFakeData, renderApp } from "@/test/fakes";

// Pin the clock: Friday 13 November 2026, 11:30.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 10, 13, 11, 30));
});
afterEach(() => {
  vi.useRealTimers();
});

async function openCapture() {
  await screen.findByRole("heading", { level: 1 });
  fireEvent.keyDown(window, {
    code: "Space",
    key: " ",
    ctrlKey: true,
    altKey: true,
  });
  return within(await screen.findByRole("dialog", { name: "Quick capture" }));
}

test("a line with a time becomes an event, shown before it is added", async () => {
  const data = createFakeData();
  renderApp(data);
  const capture = await openCapture();

  fireEvent.change(capture.getByLabelText("Quick capture"), {
    target: { value: "Dentist next Tuesday 3pm" },
  });
  expect(capture.getByText("· Tue 17 Nov, 15:00–16:00")).toBeDefined();
  expect(capture.getByRole("radio", { name: "Event" })).toHaveProperty(
    "checked",
    true,
  );
  fireEvent.click(capture.getByRole("button", { name: "Add" }));

  expect(
    await screen.findByText(
      "Added the event “Dentist” · Tue 17 Nov, 15:00–16:00",
    ),
  ).toBeDefined();
  expect(screen.queryByRole("dialog", { name: "Quick capture" })).toBeNull();
  const [event] = await data.listEvents("local");
  expect(event).toMatchObject({
    title: "Dentist",
    date: "2026-11-17",
    startMinute: 900,
    endMinute: 960,
    reminder: 15,
  });
});

test("a date or “due” makes a task, and the person can switch what it becomes", async () => {
  const data = createFakeData();
  renderApp(data);
  const capture = await openCapture();

  const field = capture.getByLabelText("Quick capture");
  fireEvent.change(field, { target: { value: "essay due friday 5pm !high" } });
  expect(
    capture.getByText("· Due Fri 20 Nov at 17:00 · High priority"),
  ).toBeDefined();
  fireEvent.click(capture.getByRole("radio", { name: "Event" }));
  expect(capture.getByText("· Fri 20 Nov, 17:00–18:00")).toBeDefined();
  fireEvent.click(capture.getByRole("radio", { name: "Task" }));
  fireEvent.submit(field);

  await waitFor(async () =>
    expect(await data.listTasks("local")).toMatchObject([
      {
        title: "essay",
        dueDate: "2026-11-20",
        dueTime: "17:00",
        priority: "high",
      },
    ]),
  );
});

test("Command-K offers quick capture", async () => {
  renderApp(createFakeData());
  await screen.findByRole("heading", { level: 1 });
  fireEvent.keyDown(window, { key: "k", metaKey: true });
  fireEvent.click(await screen.findByRole("option", { name: /Quick capture/ }));
  expect(
    await screen.findByRole("dialog", { name: "Quick capture" }),
  ).toBeDefined();
});
