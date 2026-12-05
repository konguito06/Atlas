import type { StoredFile } from "./library";

// How an app reaches imported files, which live outside the database: on
// desktop, in a folder beside it, handled by native code. Screens take one
// of these as a prop, so tests can pass a fake.

/** A file just imported, with the words found in it (a PDF's text). */
export interface ImportedFile extends StoredFile {
  text: string;
}

export interface FileAccess {
  /**
   * Lets the person choose files, and copies them in. Resolves to nothing
   * if they chose none.
   */
  pick(): Promise<ImportedFile[]>;
  /** An address the interface can show a PDF or image at. */
  url(storedName: string): Promise<string>;
  /** Opens a file in the app the device opens it with. */
  open(storedName: string): Promise<void>;
  /** Removes stored files that are not in `keep`. */
  removeUnused(keep: string[]): Promise<void>;
}
