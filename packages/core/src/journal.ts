import type { AtlasDocument } from "./document";

// The daily journal (roadmap step 10): one entry a day, written in the same
// document format as notes, with an optional mood. The assistant reads it
// only when a question needs it, and writes in it only after asking.

/** How the day felt, from 1 (awful) to 5 (great). */
export const JOURNAL_MOODS = [1, 2, 3, 4, 5] as const;
export type JournalMood = (typeof JOURNAL_MOODS)[number];

export const MOOD_LABELS: Record<JournalMood, string> = {
  1: "Awful",
  2: "Bad",
  3: "Okay",
  4: "Good",
  5: "Great",
};

/** An entry as lists show it: its date, mood and words. */
export interface JournalSummary {
  /** YYYY-MM-DD, local: one entry a day. */
  date: string;
  mood: JournalMood | null;
  /** The entry's words, as `documentToPlainText` gives them. */
  text: string;
  updatedAt: string;
}

export interface JournalEntry {
  date: string;
  mood: JournalMood | null;
  content: AtlasDocument;
}

export interface JournalData {
  /** Newest first. Days with no words and no mood are left out. */
  listJournal(workspaceId: string): Promise<JournalSummary[]>;
  /** The day's entry, or null if nothing was written that day. */
  getJournalEntry(
    workspaceId: string,
    date: string,
  ): Promise<JournalEntry | null>;
  /**
   * Writes a day's entry, starting it if there is none. Only what is passed
   * changes: the words, the mood (null clears it), or both.
   */
  saveJournalEntry(input: {
    workspaceId: string;
    date: string;
    content?: AtlasDocument;
    mood?: JournalMood | null;
  }): Promise<JournalSummary>;
  deleteJournalEntry(workspaceId: string, date: string): Promise<void>;
}

/** The first words of an entry, for a list. */
export function journalPreview(text: string, length = 120): string {
  const flat = text.replace(/\s+/g, " ").trim();
  if (flat.length <= length) return flat;
  const cut = flat.lastIndexOf(" ", length);
  return `${flat.slice(0, cut > 40 ? cut : length)}…`;
}
