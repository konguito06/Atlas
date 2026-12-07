import { type AtlasDocument, markdownToDocument } from "@atlas/core";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import type { Editor } from "@tiptap/react";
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

const doc = (markdown: string): AtlasDocument => markdownToDocument(markdown);

async function openJournal(data = createFakeData()) {
  renderApp(data);
  fireEvent.click(await screen.findByRole("button", { name: "Documents" }));
  fireEvent.click(await screen.findByRole("button", { name: "Journal" }));
  return data;
}

async function editor(): Promise<Editor> {
  const surface = await screen.findByLabelText("Document content");
  return (surface as unknown as { editor: Editor }).editor;
}

test("today's entry is written like a note and saves by itself", async () => {
  const data = await openJournal();
  expect(
    await screen.findByRole("heading", { level: 1, name: "Today" }),
  ).toBeDefined();

  (await editor()).commands.insertContent("Long day, but the exam went well.");
  await waitFor(
    async () =>
      expect(
        (await data.getJournalEntry("workspace-1", "2026-11-13"))?.content,
      ).toEqual(doc("Long day, but the exam went well.")),
    { timeout: 3000 },
  );
});

test("the day's mood is picked, and picked again to clear it", async () => {
  const data = await openJournal();
  const good = await screen.findByRole("button", { name: "Good" });
  fireEvent.click(good);
  await waitFor(async () =>
    expect(
      (await data.getJournalEntry("workspace-1", "2026-11-13"))?.mood,
    ).toBe(4),
  );
  await waitFor(() => expect(good.getAttribute("aria-pressed")).toBe("true"));
  fireEvent.click(good);
  await waitFor(async () =>
    expect(
      (await data.getJournalEntry("workspace-1", "2026-11-13"))?.mood,
    ).toBeNull(),
  );
});

test("earlier days are listed and opened, and the future is not", async () => {
  await openJournal(
    createFakeData({
      journal: [
        {
          date: "2026-11-11",
          mood: 5,
          content: doc("The statistics exam went well."),
        },
        { date: "2026-11-12", mood: null, content: doc("Tired.") },
      ],
    }),
  );
  const earlier = within(
    await screen.findByRole("list", { name: "Earlier entries" }),
  );
  expect(
    earlier.getAllByRole("listitem").map((item) => item.textContent),
  ).toEqual([
    "Thu 12 NovTired.",
    "Wed 11 NovThe statistics exam went well.Great",
  ]);
  expect(screen.getByRole("button", { name: "Next day" })).toHaveProperty(
    "disabled",
    true,
  );

  fireEvent.click(earlier.getByRole("button", { name: /Wed 11 Nov/ }));
  expect(
    await screen.findByRole("heading", {
      level: 1,
      name: "Wednesday 11 November",
    }),
  ).toBeDefined();
  expect(
    await screen.findByText("The statistics exam went well."),
  ).toBeDefined();
  expect(
    screen.getByRole("button", { name: "Great" }).getAttribute("aria-pressed"),
  ).toBe("true");

  fireEvent.click(screen.getByRole("button", { name: "Previous day" }));
  expect(
    await screen.findByRole("heading", {
      level: 1,
      name: "Tuesday 10 November",
    }),
  ).toBeDefined();
});

test("Command-K finds an entry by its words and opens that day", async () => {
  renderApp(
    createFakeData({
      journal: [
        {
          date: "2026-11-11",
          mood: 5,
          content: doc("Dinner with Ana after the exam."),
        },
      ],
    }),
  );
  await screen.findByRole("heading", { level: 1 });
  fireEvent.keyDown(window, { key: "k", metaKey: true });
  fireEvent.change(await screen.findByRole("combobox"), {
    target: { value: "dinner ana" },
  });
  fireEvent.click(
    await screen.findByRole("option", { name: /Journal, Wed 11 Nov/ }),
  );
  expect(
    await screen.findByRole("heading", {
      level: 1,
      name: "Wednesday 11 November",
    }),
  ).toBeDefined();
});
