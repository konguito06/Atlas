import { describe, expect, test } from "vitest";
import type { DocumentSummary } from "./data";
import {
  daysLeftInTrash,
  fileKindOf,
  findDocuments,
  formatFileSize,
  titleFromFileName,
  trashCutoff,
  validateFolderName,
} from "./library";

const doc = (
  title: string,
  updatedAt: string,
  extra: Partial<DocumentSummary> = {},
): DocumentSummary => ({
  id: title,
  title,
  type: "text",
  favorite: false,
  folderId: null,
  createdAt: "2026-11-01T00:00:00.000Z",
  updatedAt,
  ...extra,
});

const documents = [
  doc("Trip plan", "2026-11-10T10:00:00.000Z", { folderId: "travel" }),
  doc("Reading list", "2026-11-12T10:00:00.000Z", { favorite: true }),
  doc("Lisbon trip budget", "2026-11-11T10:00:00.000Z", {
    folderId: "travel",
    favorite: true,
  }),
  doc("", "2026-11-09T10:00:00.000Z"),
];
const titles = (found: DocumentSummary[]) => found.map((item) => item.title);

describe("findDocuments", () => {
  test("lists everything, most recently edited first", () => {
    expect(titles(findDocuments(documents, { kind: "all" }))).toEqual([
      "Reading list",
      "Lisbon trip budget",
      "Trip plan",
      "",
    ]);
  });

  test("narrows to favourites or to one folder", () => {
    expect(titles(findDocuments(documents, { kind: "favorites" }))).toEqual([
      "Reading list",
      "Lisbon trip budget",
    ]);
    expect(
      titles(findDocuments(documents, { kind: "folder", folderId: "travel" })),
    ).toEqual(["Lisbon trip budget", "Trip plan"]);
  });

  test("matches every word typed, in any order and any case", () => {
    expect(titles(findDocuments(documents, { kind: "all" }, "TRIP"))).toEqual([
      "Lisbon trip budget",
      "Trip plan",
    ]);
    expect(
      titles(findDocuments(documents, { kind: "all" }, " budget lisbon ")),
    ).toEqual(["Lisbon trip budget"]);
    expect(findDocuments(documents, { kind: "all" }, "trip paris")).toEqual([]);
  });

  test("searches inside the part of the library on show", () => {
    expect(
      titles(findDocuments(documents, { kind: "favorites" }, "trip")),
    ).toEqual(["Lisbon trip budget"]);
  });
});

test("a folder name is trimmed, and a blank one is refused", () => {
  expect(validateFolderName("  Travel ")).toEqual({
    ok: true,
    value: "Travel",
  });
  expect(validateFolderName("   ")).toEqual({
    ok: false,
    message: "Give the folder a name.",
  });
});

describe("the trash", () => {
  const now = new Date("2026-12-05T12:00:00.000Z");

  test("keeps documents for 30 days", () => {
    expect(trashCutoff(now)).toBe("2026-11-05T12:00:00.000Z");
  });

  test("counts the whole days a document has left", () => {
    expect(daysLeftInTrash("2026-12-05T11:59:59.000Z", now)).toBe(30);
    expect(daysLeftInTrash("2026-11-06T13:00:00.000Z", now)).toBe(2);
    expect(daysLeftInTrash("2026-11-05T13:00:00.000Z", now)).toBe(1);
    expect(daysLeftInTrash("2026-10-01T00:00:00.000Z", now)).toBe(0);
  });
});

describe("imported files", () => {
  test("open in ATLAS when they are PDFs or images", () => {
    expect(fileKindOf("Syllabus.PDF")).toBe("pdf");
    expect(fileKindOf("photo.heic")).toBe("image");
    expect(fileKindOf("slides.pptx")).toBe("other");
    expect(fileKindOf("README")).toBe("other");
  });

  test("are named after the file, without its extension", () => {
    expect(titleFromFileName("Week 3 notes.final.docx")).toBe(
      "Week 3 notes.final",
    );
    expect(titleFromFileName(".env")).toBe(".env");
  });

  test("say their size the way people do", () => {
    expect(formatFileSize(512)).toBe("512 B");
    expect(formatFileSize(48213)).toBe("48 KB");
    expect(formatFileSize(2_400_000)).toBe("2.4 MB");
    expect(formatFileSize(3_100_000_000)).toBe("3.1 GB");
  });
});

test("the library can show only notes, or only imported files", () => {
  const note = doc("Plan", "2026-11-10T10:00:00.000Z");
  const pdf = doc("Syllabus", "2026-11-11T10:00:00.000Z", { type: "file" });

  expect(
    titles(findDocuments([note, pdf], { kind: "type", type: "file" })),
  ).toEqual(["Syllabus"]);
  expect(
    titles(findDocuments([note, pdf], { kind: "type", type: "text" })),
  ).toEqual(["Plan"]);
});
