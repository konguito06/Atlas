import type { Goal } from "@atlas/core";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createFakeData, renderApp, taskNamed } from "@/test/fakes";

// Pin the clock: Friday 13 November 2026, 11:30.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 10, 13, 11, 30));
});
afterEach(() => {
  vi.useRealTimers();
});

const run: Goal = {
  id: "run",
  title: "Run 10 km",
  notes: "",
  targetDate: "2026-12-01",
  measure: { current: 3, target: 10, unit: "km" },
  links: [],
  achievedAt: null,
  createdAt: "2026-11-01T08:00:00.000Z",
};

async function openGoals(data = createFakeData()) {
  renderApp(data);
  fireEvent.click(await screen.findByRole("button", { name: "Tasks & Exams" }));
  fireEvent.click(await screen.findByRole("radio", { name: "Goals" }));
  return data;
}

test("a goal is added with a date, a measure and the tasks that lead to it", async () => {
  const data = await openGoals(
    createFakeData({
      tasks: [
        taskNamed("Mock exam"),
        taskNamed("Read notes", { status: "done" }),
      ],
    }),
  );
  expect(await screen.findByText(/No goals yet/)).toBeDefined();

  fireEvent.click(screen.getByRole("button", { name: "New goal" }));
  const dialog = within(
    await screen.findByRole("dialog", { name: "New goal" }),
  );
  fireEvent.change(dialog.getByLabelText("Title"), {
    target: { value: "Pass Statistics" },
  });
  fireEvent.change(dialog.getByLabelText("By (optional)"), {
    target: { value: "2026-12-01" },
  });
  fireEvent.change(dialog.getByLabelText("Leads to it"), {
    target: { value: "task:Mock exam" },
  });
  expect(
    within(dialog.getByRole("list", { name: "Linked" })).getByText("Mock exam"),
  ).toBeDefined();
  fireEvent.click(dialog.getByRole("button", { name: "Add goal" }));

  const list = within(await screen.findByRole("list", { name: "Goals" }));
  expect(await list.findByText("By Tue 1 Dec · In 18 days")).toBeDefined();
  expect(list.getByText("0 of 1 tasks")).toBeDefined();
  expect(
    list
      .getByRole("progressbar", { name: "Pass Statistics progress" })
      .getAttribute("aria-valuenow"),
  ).toBe("0");
  expect(await data.listGoals("workspace-1")).toMatchObject([
    {
      title: "Pass Statistics",
      links: [{ kind: "task", targetId: "Mock exam" }],
    },
  ]);
});

test("a measured goal shows how far along it is, and is updated in its dialog", async () => {
  const data = await openGoals(createFakeData({ goals: [run] }));
  const list = within(await screen.findByRole("list", { name: "Goals" }));
  expect(list.getByText("3 of 10 km")).toBeDefined();
  expect(list.getByText("30%")).toBeDefined();

  fireEvent.click(list.getByRole("button", { name: "Open Run 10 km" }));
  const dialog = within(await screen.findByRole("dialog", { name: "Goal" }));
  fireEvent.change(dialog.getByLabelText("So far"), {
    target: { value: "5.5" },
  });
  fireEvent.click(dialog.getByRole("button", { name: "Save" }));
  expect(await list.findByText("55%")).toBeDefined();
  expect((await data.listGoals("workspace-1"))[0]?.measure?.current).toBe(5.5);
});

test("a measure needs a target above zero", async () => {
  await openGoals(createFakeData({ goals: [run] }));
  fireEvent.click(
    await screen.findByRole("button", { name: "Open Run 10 km" }),
  );
  const dialog = within(await screen.findByRole("dialog", { name: "Goal" }));
  fireEvent.change(dialog.getByLabelText("Target"), { target: { value: "0" } });
  fireEvent.click(dialog.getByRole("button", { name: "Save" }));
  expect((await dialog.findByRole("alert")).textContent).toBe(
    "The target must be more than zero.",
  );
});

test("an achieved goal moves to Achieved, and can be reopened", async () => {
  await openGoals(createFakeData({ goals: [run] }));
  fireEvent.click(
    await screen.findByRole("button", { name: "Open Run 10 km" }),
  );
  fireEvent.click(
    within(await screen.findByRole("dialog", { name: "Goal" })).getByRole(
      "button",
      {
        name: "Mark achieved",
      },
    ),
  );
  const achieved = within(
    await screen.findByRole("list", { name: "Achieved" }),
  );
  expect(achieved.getByText("Achieved Fri 13 Nov")).toBeDefined();
  expect(achieved.getByText("100%")).toBeDefined();
  await waitFor(() =>
    expect(screen.queryByRole("list", { name: "Goals" })).toBeNull(),
  );

  fireEvent.click(achieved.getByRole("button", { name: "Open Run 10 km" }));
  fireEvent.click(
    within(await screen.findByRole("dialog", { name: "Goal" })).getByRole(
      "button",
      {
        name: "Reopen",
      },
    ),
  );
  expect(await screen.findByRole("list", { name: "Goals" })).toBeDefined();
});
