import { addDays, toLocalDate } from "@atlas/core";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import {
  createFakeData,
  documentNamed,
  eventNamed,
  examNamed,
  renderApp,
  taskNamed,
} from "@/test/fakes";

const soon = addDays(toLocalDate(new Date()), 3);
const slides = documentNamed("Lecture slides", "slides");
const notes = documentNamed("Reading notes", "notes");
const essay = taskNamed("Write the essay", { id: "essay", dueDate: soon });
const lecture = eventNamed("History lecture", soon, 600, 660, {
  id: "lecture",
});
const history = examNamed("History", addDays(soon, 7), { id: "history" });

async function section(name: "Documents" | "Tasks & Exams" | "Schedule") {
  fireEvent.click(await screen.findByRole("button", { name }));
}

async function openDocument(title: string) {
  await section("Documents");
  fireEvent.click(await screen.findByRole("button", { name: `Open ${title}` }));
  await screen.findByLabelText("Document title");
}

const chips = () =>
  within(screen.getByRole("list", { name: "Links" }))
    .queryAllByRole("button", { name: /^Open / })
    .map((button) => button.textContent);

const linkedInDialog = () => {
  const list = within(screen.getByRole("dialog")).queryByRole("list", {
    name: "Linked documents",
  });
  return list
    ? within(list)
        .getAllByRole("button", { name: /^Open / })
        .map((button) => button.textContent)
    : [];
};

test("a document is linked from its page, and its link leads to the task", async () => {
  renderApp(
    createFakeData({
      documents: [slides],
      tasks: [essay],
      events: [lecture],
      exams: [history],
    }),
  );
  await openDocument("Lecture slides");

  fireEvent.click(
    screen.getByRole("button", { name: "Link to a task, event or exam…" }),
  );
  const picker = within(await screen.findByRole("dialog", { name: "Link to" }));
  expect(picker.getByRole("list", { name: "Tasks" })).toBeDefined();
  expect(picker.getByRole("list", { name: "Events" })).toBeDefined();
  fireEvent.change(picker.getByLabelText("Find a task, event or exam"), {
    target: { value: "essay" },
  });
  fireEvent.click(
    picker.getByRole("button", { name: "Link to Write the essay" }),
  );

  await waitFor(() => expect(chips()).toEqual(["Write the essay"]));
  expect(screen.queryByRole("dialog", { name: "Link to" })).toBeNull();

  fireEvent.click(screen.getByRole("button", { name: "Open Write the essay" }));
  await screen.findByRole("dialog");
  await waitFor(() => expect(linkedInDialog()).toEqual(["Lecture slides"]));
});

test("a link can be removed from the document's page", async () => {
  renderApp(
    createFakeData({
      documents: [slides],
      events: [lecture],
      links: [{ documentId: "slides", kind: "event", targetId: "lecture" }],
    }),
  );
  await openDocument("Lecture slides");
  await waitFor(() => expect(chips()).toEqual(["History lecture"]));

  fireEvent.click(
    screen.getByRole("button", { name: "Unlink History lecture" }),
  );

  await waitFor(() => expect(chips()).toEqual([]));
});

test("a task's dialog links a document, and opens it", async () => {
  renderApp(createFakeData({ documents: [slides, notes], tasks: [essay] }));
  await section("Tasks & Exams");
  fireEvent.click(
    await screen.findByRole("button", { name: "Open Write the essay" }),
  );
  const dialog = within(await screen.findByRole("dialog"));

  fireEvent.change(dialog.getByLabelText("Documents (optional)"), {
    target: { value: "notes" },
  });
  await waitFor(() => expect(linkedInDialog()).toEqual(["Reading notes"]));
  expect(
    within(dialog.getByLabelText("Documents (optional)"))
      .getAllByRole("option")
      .map((option) => option.textContent),
  ).toEqual(["Link a document…", "Lecture slides"]);

  fireEvent.click(dialog.getByRole("button", { name: "Open Reading notes" }));
  expect(
    ((await screen.findByLabelText("Document title")) as HTMLInputElement)
      .value,
  ).toBe("Reading notes");
});

test("an event and an exam show their documents, which can be unlinked", async () => {
  renderApp(
    createFakeData({
      documents: [slides, notes],
      events: [lecture],
      exams: [history],
      links: [
        { documentId: "slides", kind: "event", targetId: "lecture" },
        { documentId: "slides", kind: "exam", targetId: "history" },
        { documentId: "notes", kind: "exam", targetId: "history" },
      ],
    }),
  );
  await openDocument("Lecture slides");
  await waitFor(() => expect(chips()).toEqual(["History lecture", "History"]));

  // From the document to the event in the calendar.
  fireEvent.click(screen.getByRole("button", { name: "Open History lecture" }));
  await screen.findByRole("dialog");
  await waitFor(() => expect(linkedInDialog()).toEqual(["Lecture slides"]));
  fireEvent.click(
    within(screen.getByRole("dialog")).getByRole("button", { name: "Cancel" }),
  );

  // The exam has two documents; unlinking one keeps the other.
  await section("Tasks & Exams");
  fireEvent.click(await screen.findByRole("radio", { name: "Exams" }));
  fireEvent.click(await screen.findByRole("button", { name: "Open History" }));
  await screen.findByRole("dialog");
  await waitFor(() =>
    expect(linkedInDialog()).toEqual(["Lecture slides", "Reading notes"]),
  );
  fireEvent.click(
    within(screen.getByRole("dialog")).getByRole("button", {
      name: "Unlink Lecture slides",
    }),
  );
  await waitFor(() => expect(linkedInDialog()).toEqual(["Reading notes"]));
});
