# 0006: Imported files, links to tasks and events, and auto-delete into a trash

Status: accepted, 2026-12-05

## Context

Documents can only hold rich-text notes written in ATLAS. Much of what a day needs already exists as a file: lecture slides, a PDF reading, a ticket, a scanned form. These files belong next to the task, event or exam they are for. Many are only useful until that event is over, after which they are clutter.

## Decision

### Two kinds of document

- **Notes** are the existing rich-text documents (`type: "text"`, decision 0001). They are still created in ATLAS.
- **Imported files** are a second document type, `"file"`. Any file can be imported. ATLAS copies it into its own data folder (`~/Library/Application Support/com.konguito06.atlas/files/`), so moving or deleting the original does not break it. The database stores the copy's name, original file name, size and kind. The file's bytes stay out of SQLite.
- **PDFs and images open inside ATLAS.** Every other kind (Word, PowerPoint, Excel, and so on) is stored, listed and linked like the rest, and opens in its own Mac app.
- **A PDF's text is extracted when it is imported.** Search and the assistant read that text, the way they read `documentToPlainText` for notes. Images and other files are found by name only, at first.
- With a second type, the New document choice and the type filters arrive in the library, as decided in CLAUDE.md under Document editor.

### Links

- **A document can be linked to several tasks, events and exams**, and each of those can have several documents. Links live in their own table, one row per pair.
- Deleting a task, event or exam removes its links and keeps the documents. Deleting a document removes its links.
- The task, event and exam views list their documents. The document view lists what it is linked to. Links can be added from either side, and by the assistant with approval (decision 0005).

### Auto-delete

- **A document can be set to move to the trash once its events are over.** This is off by default and set per document. It can be switched on only while the document is linked to at least one event, and it works the same for notes and imported files.
- **"Over" means every linked event has ended.** Its end time has passed, or the day has passed for an all-day event. Linked tasks and exams do not count. When recurring events arrive, a recurring event counts as over after its last occurrence. One with no end never is.
- **The check runs when ATLAS opens and every few minutes while it is open.** Nothing runs in the background while ATLAS is closed, so a document can move to the trash a little after its event ended.

### The trash

- **Every deletion of a document goes to a trash**, whether it comes from auto-delete, from the person or from the assistant. The trash is an area of the Documents library.
- **Documents in the trash can be restored, with their links, for 30 days.** After that they, and any imported file's copy, are deleted for good. The trash can also be emptied by hand.
- Documents in the trash are left out of search, the assistant's reads, Home and the counts.

## Consequences

- `AtlasData` gains import, links, auto-delete and trash operations. That needs a migration, the shared contract tests and the desktop fake to change too.
- Native code (`src-tauri/src/files.rs`) shows the file chooser, copies files into the data folder, opens them in their own app and removes unused ones. The web view never receives a path from the Mac, only stored names, and reads a file through the Tauri asset protocol, limited to the files folder. Stored files are removed when no document uses them, at start-up and hourly, never within an hour of being copied in.
- PDF text is extracted with pdf.js in the web view, when a file is imported (decided 2026-12-05). Native extractors in Rust were rejected because the release build aborts on any panic, and they are known to panic on unusual PDFs; in the web view a PDF that cannot be read simply has no text. PDFs that are only scans have no text without OCR (macOS Vision), which is left for later.
- Imported files use disk space outside the database. The library should show how much.
- The trash also limits the cost of a mistaken assistant delete for documents (decision 0005). Other kinds of item still need their own undo.
- Sync (later) will need to carry files as well as rows.
