import { minutesOfDay, toLocalDate } from "@atlas/core";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import {
  createFakeData,
  eventNamed,
  fakeAssistantAccess,
  fakeFileAccess,
  fakeNotifications,
  renderApp,
  taskNamed,
} from "@/test/fakes";

// An event starting ten minutes from now, with a reminder fifteen minutes
// before: its reminder came five minutes ago, which is still to be sent.
function soonEvent() {
  const now = new Date();
  const start = minutesOfDay(now) + 10;
  return eventNamed("Dentist", toLocalDate(now), start, start + 30, {
    reminder: 15,
    location: "Clinic",
  });
}

function open(
  data: ReturnType<typeof createFakeData>,
  notifications: ReturnType<typeof fakeNotifications>,
) {
  renderApp(data, fakeAssistantAccess(), fakeFileAccess(), notifications);
}

test("a reminder that is due is sent once, as a notification", async () => {
  const notifications = fakeNotifications("granted");
  const data = createFakeData({ events: [soonEvent()] });
  open(data, notifications);

  await waitFor(() =>
    expect(notifications.sent).toEqual([
      {
        title: "Dentist",
        body: expect.stringMatching(/, in 15 minutes · Clinic$/),
      },
    ]),
  );
  // It is recorded as sent, so a restart does not send it again.
  const key = `event:Dentist:${toLocalDate(new Date())}:15`;
  await waitFor(async () =>
    expect(await data.unsentReminders([key])).toEqual([]),
  );
});

test("nothing is sent while notifications are not allowed", async () => {
  const notifications = fakeNotifications("unknown");
  open(createFakeData({ events: [soonEvent()] }), notifications);

  await screen.findByRole("heading", { level: 1 });
  await new Promise((done) => setTimeout(done, 50));
  expect(notifications.sent).toEqual([]);
});

test("Settings asks for notifications, and sets the reminders new things start with", async () => {
  const notifications = fakeNotifications("unknown");
  open(createFakeData(), notifications);
  fireEvent.click(await screen.findByRole("button", { name: "Settings" }));
  const reminders = within(
    await screen.findByRole("region", { name: "Reminders" }),
  );

  expect(
    reminders.getByText("Not allowed yet. Reminders need notifications."),
  ).toBeDefined();
  fireEvent.click(
    reminders.getByRole("button", { name: "Allow notifications" }),
  );
  expect(
    await reminders.findByText(
      "Allowed. Reminders appear in Notification Centre.",
    ),
  ).toBeDefined();

  fireEvent.change(reminders.getByLabelText("Reminder for new events"), {
    target: { value: "60" },
  });

  // A new event now starts with that reminder.
  fireEvent.click(screen.getByRole("button", { name: "Schedule" }));
  fireEvent.click(await screen.findByRole("radio", { name: "Calendar" }));
  fireEvent.click(await screen.findByRole("button", { name: "Add event" }));
  expect(
    (
      within(screen.getByRole("dialog")).getByLabelText(
        "Reminder",
      ) as HTMLSelectElement
    ).value,
  ).toBe("60");
});

test("a refusal says where to turn notifications on", async () => {
  const notifications = fakeNotifications("unknown", "denied");
  open(createFakeData(), notifications);
  fireEvent.click(await screen.findByRole("button", { name: "Settings" }));

  fireEvent.click(
    await screen.findByRole("button", { name: "Allow notifications" }),
  );

  expect((await screen.findByRole("alert")).textContent).toBe(
    "Notifications are off for ATLAS. Turn them on in System Settings, under Notifications.",
  );
});

test("a task has a reminder once it has a due date", async () => {
  open(
    createFakeData({
      tasks: [
        taskNamed("Someday"),
        taskNamed("Rent", { dueDate: "2030-01-01", reminder: 0 }),
      ],
    }),
    fakeNotifications(),
  );
  fireEvent.click(
    await screen.findByRole("button", { name: /^Tasks & Exams/ }),
  );

  fireEvent.click(await screen.findByRole("button", { name: "Open Someday" }));
  expect(
    within(screen.getByRole("dialog")).queryByLabelText("Reminder"),
  ).toBeNull();
  fireEvent.click(
    within(screen.getByRole("dialog")).getByRole("button", { name: "Cancel" }),
  );

  fireEvent.click(await screen.findByRole("button", { name: "Open Rent" }));
  expect(
    (
      within(screen.getByRole("dialog")).getByLabelText(
        "Reminder",
      ) as HTMLSelectElement
    ).value,
  ).toBe("0");
});
