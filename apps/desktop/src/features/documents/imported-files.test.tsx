import type { ImportedFile } from "@atlas/core";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import {
  createFakeData,
  documentNamed,
  fakeAssistantAccess,
  fakeFileAccess,
  renderApp,
} from "@/test/fakes";

const syllabus: ImportedFile = {
  storedName: "a1.pdf",
  originalName: "Syllabus 2026.pdf",
  size: 48213,
  kind: "pdf",
  text: "Week one: introduction",
};
const photo: ImportedFile = {
  storedName: "b2.jpg",
  originalName: "Whiteboard.jpg",
  size: 2_400_000,
  kind: "image",
  text: "",
};
const slides: ImportedFile = {
  storedName: "c3.pptx",
  originalName: "Lecture 4.pptx",
  size: 830_000,
  kind: "other",
  text: "",
};

async function openLibrary() {
  fireEvent.click(await screen.findByRole("button", { name: "Documents" }));
  return within(await screen.findByRole("navigation", { name: "Library" }));
}

function listed() {
  const list = screen.queryByRole("list", { name: "Documents" });
  return list
    ? within(list)
        .getAllByRole("button", { name: /^Open / })
        .map((button) => button.textContent)
    : [];
}

test("an imported PDF opens at once, shows inside ATLAS and opens in its own app", async () => {
  const files = fakeFileAccess([[syllabus]]);
  renderApp(createFakeData(), fakeAssistantAccess(), files);
  await openLibrary();

  fireEvent.click(screen.getByRole("button", { name: "Import file…" }));

  const title = (await screen.findByLabelText(
    "Document title",
  )) as HTMLInputElement;
  expect(title.value).toBe("Syllabus 2026");
  expect(screen.getByText("Syllabus 2026.pdf")).toBeDefined();
  expect(screen.getByText("48 KB")).toBeDefined();
  expect(screen.getByText(/^Imported /)).toBeDefined();
  const viewer = (await screen.findByTitle(
    "Syllabus 2026",
  )) as HTMLIFrameElement;
  expect(viewer.src).toBe("https://files.test/a1.pdf");
  // A file has no editor of its own.
  expect(screen.queryByRole("textbox", { name: /editor/i })).toBeNull();

  fireEvent.click(screen.getByRole("button", { name: "Open in Default App" }));
  await waitFor(() => expect(files.opened).toEqual(["a1.pdf"]));
});

test("several files are added to the list, and Files and Notes show each kind", async () => {
  const files = fakeFileAccess([[photo, slides]]);
  renderApp(
    createFakeData({ documents: [documentNamed("Plan", "plan")] }),
    fakeAssistantAccess(),
    files,
  );
  const library = await openLibrary();

  fireEvent.click(screen.getByRole("button", { name: "Import file…" }));
  await waitFor(() =>
    expect(listed()).toEqual(
      expect.arrayContaining(["Whiteboard", "Lecture 4"]),
    ),
  );
  expect(screen.getByText("2.4 MB")).toBeDefined();

  fireEvent.click(library.getByRole("button", { name: "Files" }));
  await waitFor(() =>
    expect([...listed()].sort()).toEqual(["Lecture 4", "Whiteboard"]),
  );
  fireEvent.click(library.getByRole("button", { name: "Notes" }));
  await waitFor(() => expect(listed()).toEqual(["Plan"]));
});

test("an image shows inside ATLAS, and any other file says it opens elsewhere", async () => {
  renderApp(
    createFakeData({
      documents: [
        documentNamed("Whiteboard", "w", { type: "file", file: photo }),
        documentNamed("Lecture 4", "l", { type: "file", file: slides }),
      ],
    }),
  );
  await openLibrary();

  fireEvent.click(
    await screen.findByRole("button", { name: "Open Whiteboard" }),
  );
  expect(
    (
      (await screen.findByRole("img", {
        name: "Whiteboard",
      })) as HTMLImageElement
    ).src,
  ).toBe("https://files.test/b2.jpg");

  fireEvent.click(screen.getByText("Documents", { selector: "button" }));
  fireEvent.click(
    await screen.findByRole("button", { name: "Open Lecture 4" }),
  );
  expect(
    await screen.findByText("This kind of file opens in its own app."),
  ).toBeDefined();
});

test("choosing no file changes nothing", async () => {
  renderApp(createFakeData(), fakeAssistantAccess(), fakeFileAccess([[]]));
  await openLibrary();

  fireEvent.click(screen.getByRole("button", { name: "Import file…" }));

  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Import file…" })).toHaveProperty(
      "disabled",
      false,
    ),
  );
  expect(screen.queryByLabelText("Document title")).toBeNull();
});

test("when the app opens, files no document uses are cleared, keeping trashed ones", async () => {
  const files = fakeFileAccess();
  renderApp(
    createFakeData({
      documents: [
        documentNamed("Syllabus", "s", { type: "file", file: syllabus }),
      ],
      trash: [
        {
          ...documentNamed("Whiteboard", "w", { type: "file", file: photo }),
          deletedAt: new Date().toISOString(),
        },
      ],
    }),
    fakeAssistantAccess(),
    files,
  );

  await waitFor(() =>
    expect([...(files.kept() ?? [])].sort()).toEqual(["a1.pdf", "b2.jpg"]),
  );
});
