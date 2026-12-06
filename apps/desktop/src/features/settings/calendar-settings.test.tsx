import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import {
  createFakeData,
  fakeAssistantAccess,
  fakeCalendarAccess,
  fakeFileAccess,
  renderApp,
} from "@/test/fakes";

// Pin the clock: Friday 13 November 2026, 11:30.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 10, 13, 11, 30));
});
afterEach(() => {
  vi.useRealTimers();
});

const LINK =
  "https://calendar.google.com/calendar/ical/me/private-abc/basic.ics";
const ICS = [
  "BEGIN:VCALENDAR",
  "BEGIN:VEVENT",
  "UID:dentist",
  "SUMMARY:Dentist",
  "LOCATION:Clinic",
  "DTSTART:20261113T150000",
  "DTEND:20261113T160000",
  "END:VEVENT",
  "BEGIN:VEVENT",
  "UID:trip",
  "SUMMARY:Trip",
  "DTSTART;VALUE=DATE:20261114",
  "DTEND;VALUE=DATE:20261115",
  "END:VEVENT",
  "END:VCALENDAR",
].join("\r\n");

function open(
  data = createFakeData(),
  access = fakeCalendarAccess({ [LINK]: ICS }),
) {
  renderApp(data, fakeAssistantAccess(), fakeFileAccess(), undefined, access);
  return access;
}

async function addCalendar(name: string, link: string) {
  fireEvent.click(await screen.findByRole("button", { name: "Settings" }));
  const form = within(
    await screen.findByRole("form", { name: "Add a calendar" }),
  );
  fireEvent.change(form.getByLabelText("Name"), { target: { value: name } });
  fireEvent.change(form.getByLabelText("iCal link"), {
    target: { value: link },
  });
  fireEvent.click(form.getByRole("button", { name: "Add calendar" }));
}

test("a calendar added by its link is downloaded and listed", async () => {
  const access = open();
  await addCalendar("Google", LINK);

  const list = within(
    await screen.findByRole("list", { name: "Your calendars" }),
  );
  expect(await list.findByText("2 dates · Updated 11:30")).toBeDefined();
  expect(list.getByText("Google")).toBeDefined();
  expect(access.fetched).toContain(LINK);
  expect((screen.getByLabelText("iCal link") as HTMLInputElement).value).toBe(
    "",
  );
});

test("a link that is not one, or that fails, says why", async () => {
  open(createFakeData(), fakeCalendarAccess({}));
  await addCalendar("Google", "calendar.google.com/abc");
  expect((await screen.findByRole("alert")).textContent).toContain(
    "starts with https:// or webcal://",
  );

  fireEvent.change(screen.getByLabelText("iCal link"), {
    target: { value: "https://example.com/missing.ics" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Add calendar" }));
  expect(
    await screen.findByText("The calendar could not be reached."),
  ).toBeDefined();
});

test("a calendar can be removed", async () => {
  open();
  await addCalendar("Google", LINK);
  fireEvent.click(await screen.findByRole("button", { name: "Remove Google" }));
  await waitFor(() =>
    expect(screen.queryByRole("list", { name: "Your calendars" })).toBeNull(),
  );
});

test("its events show in Schedule and on Home, read-only", async () => {
  open();
  await addCalendar("Google", LINK);
  await screen.findByText("2 dates · Updated 11:30");

  fireEvent.click(screen.getByRole("button", { name: "Home" }));
  const today = within(
    await screen.findByRole("list", { name: "Today's schedule" }),
  );
  expect(today.getByText("Dentist")).toBeDefined();

  fireEvent.click(screen.getByRole("button", { name: "Schedule" }));
  fireEvent.click(await screen.findByRole("radio", { name: "Calendar" }));
  const outside = await screen.findAllByTitle("From the calendar “Google”");
  expect(outside.map((item) => item.textContent)).toEqual(
    expect.arrayContaining([expect.stringContaining("Dentist"), "Trip"]),
  );
  expect(screen.queryByRole("button", { name: /^Dentist/ })).toBeNull();
});
