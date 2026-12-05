import { z } from "zod";
import type { DocumentSummary } from "./data";
import type { Validated } from "./dates";

// The document library: how documents are organised and found. What a
// document contains is in document.ts.

/**
 * The kinds of document ATLAS holds: notes written in it ("text"), and files
 * imported from elsewhere ("file", decision 0006). Each later kind
 * (spreadsheet, presentation, code) gets its own editor and its own content
 * format, and is added here when that editor exists.
 */
export const DOCUMENT_TYPES = ["text", "file"] as const;
export type DocumentType = (typeof DOCUMENT_TYPES)[number];

/** PDFs and images open inside ATLAS; any other file opens in its own app. */
export const FILE_KINDS = ["pdf", "image", "other"] as const;
export type FileKind = (typeof FILE_KINDS)[number];

const IMAGE_EXTENSIONS = new Set([
  "png",
  "jpg",
  "jpeg",
  "gif",
  "webp",
  "heic",
  "svg",
  "bmp",
  "tiff",
  "avif",
]);

/** How a file opens, from its name. */
export function fileKindOf(name: string): FileKind {
  const extension = name.split(".").pop()?.toLowerCase() ?? "";
  if (extension === "pdf") return "pdf";
  return IMAGE_EXTENSIONS.has(extension) ? "image" : "other";
}

/** An imported file, as the device keeps it. */
export interface StoredFile {
  /** Its name in ATLAS's own files folder, which ATLAS chose. */
  storedName: string;
  /** What it was called where it came from. */
  originalName: string;
  /** Bytes. */
  size: number;
  kind: FileKind;
}

/** "2.4 MB", "830 KB". */
export function formatFileSize(bytes: number): string {
  if (bytes < 1000) return `${bytes} B`;
  const units = ["KB", "MB", "GB"];
  let value = bytes / 1000;
  let unit = 0;
  while (value >= 1000 && unit < units.length - 1) {
    value /= 1000;
    unit++;
  }
  return `${value < 10 ? value.toFixed(1) : Math.round(value)} ${units[unit]}`;
}

/** The name of a file without its extension, as a document title. */
export function titleFromFileName(name: string): string {
  const dot = name.lastIndexOf(".");
  return (dot > 0 ? name.slice(0, dot) : name).trim();
}

export const FOLDER_NAME_MAX_LENGTH = 100;

export interface Folder {
  id: string;
  name: string;
}

const folderName = z
  .string()
  .trim()
  .min(1, "Give the folder a name.")
  .max(
    FOLDER_NAME_MAX_LENGTH,
    `Keep the name under ${FOLDER_NAME_MAX_LENGTH} characters.`,
  );

export function validateFolderName(name: string): Validated<string> {
  const parsed = folderName.safeParse(name);
  return parsed.success
    ? { ok: true, value: parsed.data }
    : {
        ok: false,
        message: parsed.error.issues[0]?.message ?? "Check the name.",
      };
}

/** Which part of the library is on show. */
export type LibraryScope =
  | { kind: "all" }
  | { kind: "favorites" }
  | { kind: "type"; type: DocumentType }
  | { kind: "folder"; folderId: string };

/**
 * The documents in one part of the library that match what was typed, most
 * recently edited first. Every word typed must appear in the title, in any
 * order and any case.
 */
export function findDocuments(
  documents: DocumentSummary[],
  scope: LibraryScope,
  query = "",
): DocumentSummary[] {
  const words = query.toLocaleLowerCase().split(/\s+/).filter(Boolean);
  return documents
    .filter(
      (document) =>
        scope.kind === "all" ||
        (scope.kind === "favorites" && document.favorite) ||
        (scope.kind === "type" && document.type === scope.type) ||
        (scope.kind === "folder" && document.folderId === scope.folderId),
    )
    .filter((document) => {
      const title = document.title.toLocaleLowerCase();
      return words.every((word) => title.includes(word));
    })
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

/** How long a document stays in the trash before it is deleted for good. */
export const TRASH_RETENTION_DAYS = 30;

const DAY_MS = 24 * 60 * 60 * 1000;

/** Documents trashed before this moment have been there too long. */
export function trashCutoff(now: Date): string {
  return new Date(now.getTime() - TRASH_RETENTION_DAYS * DAY_MS).toISOString();
}

/**
 * Days left before a trashed document is deleted for good, counting a part
 * of a day as a day: 1 on its last day, 0 once its time is up.
 */
export function daysLeftInTrash(deletedAt: string, now: Date): number {
  const end = new Date(deletedAt).getTime() + TRASH_RETENTION_DAYS * DAY_MS;
  return Math.max(0, Math.ceil((end - now.getTime()) / DAY_MS));
}

export interface FoldersData {
  /** Oldest first. */
  listFolders(workspaceId: string): Promise<Folder[]>;
  createFolder(input: {
    id: string;
    workspaceId: string;
    name: string;
  }): Promise<Folder>;
  renameFolder(id: string, name: string): Promise<Folder>;
  /** Its documents are kept and simply leave the folder. */
  deleteFolder(id: string): Promise<void>;
}
