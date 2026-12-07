import type { AssistantEngine } from "@atlas/core";
import { markdownToDocument } from "@atlas/core";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createFakeData, eventNamed, renderApp, taskNamed } from "@/test/fakes";

// Pin the clock: Friday 13 November 2026, 11:30. The week is 9 to 15 Nov.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 10, 13, 11, 30));
});
afterEach(() => {
  vi.useRealTimers();
});

function week() {
  return createFakeData({
    projects: [{ id: "p", name: "LBAW", color: "green" }],
    tasks: [
      taskNamed("Report", { projectId: "p" }),
      taskNamed("Essay", {
        status: "done",
        completedAt: "2026-11-11T15:00:00.000Z",
      }),
      taskNamed("Email tutor", { dueDate: "2026-11-12" }),
    ],
    events: [
      eventNamed("Report", "2026-11-10", 600, 720, { taskId: "Report" }),
      eventNamed("Report", "2026-11-03", 600, 660, {
        id: "old",
        taskId: "Report",
      }),
    ],
    journal: [
      { date: "2026-11-10", mood: 4, content: markdownToDocument("Good day.") },
    ],
  });
}

async function openReview(engine?: AssistantEngine) {
  renderApp(week(), engine);
  fireEvent.click(await screen.findByRole("button", { name: "Schedule" }));
  fireEvent.click(await screen.findByRole("radio", { name: "Review" }));
}

test("the week shows time by project, what was finished and left, and moods", async () => {
  await openReview();
  expect(
    await screen.findByRole("heading", { level: 1, name: "This week" }),
  ).toBeDefined();

  const figures = within(screen.getByLabelText("The week in figures"));
  expect(await figures.findByText("2 h")).toBeDefined();
  expect(figures.getByText("week before 1 h")).toBeDefined();

  const time = within(
    screen.getByRole("list", { name: "Time by project or subject" }),
  );
  expect(time.getByText("LBAW")).toBeDefined();
  expect(
    within(screen.getByRole("list", { name: "Finished" })).getByText("Essay"),
  ).toBeDefined();
  expect(
    within(screen.getByRole("list", { name: "Left open" })).getByText(
      "Email tutor",
    ),
  ).toBeDefined();
  expect(
    within(screen.getByRole("list", { name: "Moods" })).getByText("Good"),
  ).toBeDefined();
});

test("earlier weeks are looked back at, and the future is not", async () => {
  await openReview();
  expect(screen.getByRole("button", { name: "Next week" })).toHaveProperty(
    "disabled",
    true,
  );
  fireEvent.click(screen.getByRole("button", { name: "Previous week" }));
  expect(
    await screen.findByRole("heading", { level: 1, name: "2 – 8 November" }),
  ).toBeDefined();
  const time = within(
    await screen.findByRole("list", { name: "Time by project or subject" }),
  );
  expect(time.getByText("1 h")).toBeDefined();
});

test("Review my week asks Atlas for the weekly review", async () => {
  const asked: string[] = [];
  await openReview({
    async reply(conversation, { onText }) {
      asked.push(conversation.at(-1)?.text ?? "");
      onText("A solid week.");
    },
  });
  fireEvent.click(
    await screen.findByRole("button", { name: "Review my week" }),
  );
  await waitFor(() =>
    expect(asked).toEqual([
      "Give me my weekly review for the week of Mon 9 Nov (2026-11-09).",
    ]),
  );
});
