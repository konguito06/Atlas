import type { Habit } from "@atlas/core";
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

const read: Habit = {
  id: "read",
  name: "Read",
  days: [1, 2, 3, 4, 5, 6, 7],
  color: "green",
  createdAt: "2026-11-01T08:00:00.000Z",
};
const gym: Habit = {
  id: "gym",
  name: "Gym",
  days: [1, 3],
  color: "rose",
  createdAt: "2026-11-01T08:00:00.000Z",
};

async function openHabits(data = createFakeData()) {
  renderApp(data);
  fireEvent.click(await screen.findByRole("button", { name: "Tasks & Exams" }));
  fireEvent.click(await screen.findByRole("radio", { name: "Habits" }));
  return data;
}

test("a habit is added with its days, and then listed", async () => {
  const data = await openHabits();
  expect(await screen.findByText(/No habits yet/)).toBeDefined();

  fireEvent.click(screen.getByRole("button", { name: "New habit" }));
  const dialog = within(
    await screen.findByRole("dialog", { name: "New habit" }),
  );
  fireEvent.change(dialog.getByLabelText("Name"), {
    target: { value: "Stretch" },
  });
  for (const day of ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"]) {
    fireEvent.click(dialog.getByRole("button", { name: day }));
  }
  expect(dialog.getByText("Weekends")).toBeDefined();
  fireEvent.click(dialog.getByRole("button", { name: "Add habit" }));

  const list = within(await screen.findByRole("list", { name: "Habits" }));
  expect(list.getByText("Weekends · No streak yet")).toBeDefined();
  expect(await data.listHabits("workspace-1")).toMatchObject([
    { name: "Stretch", days: [6, 7] },
  ]);
});

test("a habit without a day is not added", async () => {
  await openHabits();
  fireEvent.click(await screen.findByRole("button", { name: "New habit" }));
  const dialog = within(
    await screen.findByRole("dialog", { name: "New habit" }),
  );
  fireEvent.change(dialog.getByLabelText("Name"), { target: { value: "Run" } });
  for (const day of [
    "Monday",
    "Tuesday",
    "Wednesday",
    "Thursday",
    "Friday",
    "Saturday",
    "Sunday",
  ]) {
    fireEvent.click(dialog.getByRole("button", { name: day }));
  }
  fireEvent.click(dialog.getByRole("button", { name: "Add habit" }));
  expect((await dialog.findByRole("alert")).textContent).toBe(
    "Pick at least one day.",
  );
});

test("this week's days are ticked off, and the streak follows", async () => {
  const data = createFakeData({
    habits: [read, gym],
    habitChecks: [
      { habitId: "read", date: "2026-11-11" },
      { habitId: "read", date: "2026-11-12" },
    ],
  });
  await openHabits(data);

  const list = within(await screen.findByRole("list", { name: "Habits" }));
  expect(
    await list.findByText("Every day · 2 days in a row · 2 of 12 in 30 days"),
  ).toBeDefined();
  expect(list.getByText(/^Mon and Wed/)).toBeDefined();

  const week = within(screen.getByRole("list", { name: "Read this week" }));
  expect(week.getByRole("button", { name: "Read, Saturday" })).toHaveProperty(
    "disabled",
    true,
  );
  fireEvent.click(week.getByRole("button", { name: "Read, Friday" }));
  expect(
    await list.findByText("Every day · 3 days in a row · 3 of 13 in 30 days"),
  ).toBeDefined();
  expect(
    week
      .getByRole("button", { name: "Read, Friday" })
      .getAttribute("aria-pressed"),
  ).toBe("true");

  // Gym is only for Mondays and Wednesdays: no box on the other days.
  const gymWeek = within(screen.getByRole("list", { name: "Gym this week" }));
  expect(
    gymWeek
      .getAllByRole("button")
      .map((button) => button.getAttribute("aria-label")),
  ).toEqual(["Gym, Monday", "Gym, Wednesday"]);
});

test("Home ticks off today's habits and leads to them all", async () => {
  const data = createFakeData({ habits: [read, gym] });
  renderApp(data);

  const habits = within(
    await screen.findByRole("list", { name: "Today's habits" }),
  );
  expect(
    habits.getAllByRole("listitem").map((item) => item.textContent),
  ).toEqual(["Read"]);
  fireEvent.click(
    habits.getByRole("checkbox", { name: "Mark Read as done today" }),
  );
  await waitFor(async () =>
    expect(
      await data.listHabitChecks("workspace-1", "2026-11-13", "2026-11-13"),
    ).toEqual([{ habitId: "read", date: "2026-11-13" }]),
  );
  expect(await habits.findByText("1 day")).toBeDefined();

  fireEvent.click(
    within(screen.getByRole("region", { name: "Habits" })).getByRole("button", {
      name: "All →",
    }),
  );
  expect(
    await screen.findByRole("heading", { name: "Habits", level: 1 }),
  ).toBeDefined();
});
