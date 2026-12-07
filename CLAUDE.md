# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

ATLAS is a cross-platform productivity app for macOS (desktop), iPhone and iPad. Desktop and mobile are both first-class products.

For now ATLAS is for its owner alone. Do not build for other users (accounts, sign-in, sharing, a server that holds keys) unless asked.

Current focus: build each feature on desktop first. Mobile gets the feature afterwards, so keep logic in shared packages and do not touch `apps/mobile` unless asked.

The app has four sections, always in this order: Home, Documents, Tasks & Exams, Schedule. What exists on desktop: Home (greeting, date, the assistant's sphere, quick capture, today's schedule with a day line, progress ring and figures, due-soon list, week strip, projects, recent documents), Documents (a library with title search, favourites, folders, a daily journal with moods, and a trash that keeps deleted documents for 30 days, a rich-text editor that saves by itself, imported files of any kind (PDFs and images shown in the app, others opened in their own app), links from a document to any number of tasks, events and exams, shown on both sides, and auto-delete, which moves a document to the trash once its linked events are over), Tasks & Exams with five areas (tasks with priority, status, due date, subtasks and projects; exams with a date and countdown; deadlines, which is a combined view of dated tasks and coming exams; habits, ticked off by day with streaks; goals, with progress from a measure, linked tasks, projects and habits), and Schedule with four areas (Plan, one day as a timeline with time blocks for tasks and exams and what still needs time beside it; a calendar with day, week and month views that shows the weekly timetable, events, exams and task due dates together, where events are dragged to move and resize; the timetable editor; and Review, a week looked back on, with time spent per project or subject from time blocks). Control-Option-Space, from any app, opens quick capture, which reads a plain line into a task or an event. Command-K opens search and commands: it finds documents (titles and contents), tasks, exams and events, goes to sections, and adds tasks. A Settings page holds appearance (light, dark, system), sidebar mode, reminders, outside calendars (Google, iCloud by iCal link, shown read-only in Schedule) and the assistant's key. There is no account: the app opens straight in and saves everything in a SQLite database on the Mac. Mobile is still an empty shell. There is no sync. The assistant works once the user saves a Gemini API key in Settings: it can look up everything, and, after asking each time, add, change and delete tasks, projects, exams, events, timetables and folders, and create, write in, file and trash documents.

Parked, not used by the app: the Supabase backend (`packages/db`, `supabase/`) and the sign-in logic. The server schema is behind the app (it still has deadlines, not tasks); do not extend it until sync is designed (see `docs/decisions/0002-data-on-the-device.md`).

The product vision and the order of work are in `docs/roadmap.md`. Build one phase at a time and keep its status table current.

Architectural decisions are recorded in `docs/decisions/`. Read the relevant one before changing what it covers, and add a new record when a decision changes.

- `apps/desktop` (`@atlas/desktop`): Tauri 2, React, Vite, Tailwind 4, shadcn/ui
- `apps/mobile` (`@atlas/mobile`): Expo SDK 58, Expo Router, NativeWind 4 (Tailwind 3)
- `packages/core` (`@atlas/core`): shared logic and models
- `packages/db` (`@atlas/db`): Drizzle table definitions and the access-rule tests
- `supabase/`: local Supabase config and SQL migrations

## Planned stack

Not installed yet. Add each library with the first feature that uses it.

- **Desktop:** Tiptap
- **Backend:** Supabase Storage, Realtime and Edge Functions (switched off in `supabase/config.toml` until needed)
- **Shared:** Zod, TanStack Query, Zustand, SQLite, Yjs, Gemini API

## Commands

Run from the repo root (pnpm + Turborepo).

```sh
pnpm dev:desktop   # Tauri window with hot reload
pnpm --filter @atlas/desktop dev   # then open http://localhost:1420/preview.html?theme=light|dark&assistant=1 for the design preview on sample data
pnpm dev:mobile    # Metro; press i for the iOS simulator (Expo Go)
pnpm lint          # Biome check
pnpm format        # Biome check --write
pnpm typecheck
pnpm test

# Parked server backend only; the app itself needs none of this.
# Docker Desktop must be running.
pnpm db:start      # local Supabase; Studio at http://127.0.0.1:54323
pnpm db:stop
pnpm db:reset      # rebuild the local database from supabase/migrations
pnpm db:generate --name=<change>            # migration from schema.ts changes
pnpm db:generate --custom --name=<change>   # empty migration for hand-written SQL
pnpm db:types      # regenerate packages/db/src/database.types.ts
pnpm db:test       # tests that need the database; needs db:start, not part of pnpm test

# One test file
pnpm --filter @atlas/desktop exec vitest run src/App.test.tsx
pnpm --filter @atlas/mobile exec jest src/__tests__/home-screen.test.tsx
```

If `cargo` is not found, prefix the command with `PATH="/opt/homebrew/opt/rustup/bin:$PATH"` (Homebrew's rustup is not linked into the default PATH).

## Gotchas

- React, React Native and TypeScript are pinned to the Expo SDK's versions in the `catalog:` of `pnpm-workspace.yaml`. Reference them as `"catalog:"`, never a second version. Expo breaks at runtime with two copies of React.
- Add Expo and React Native packages with `pnpm exec expo install <pkg>` from `apps/mobile` so versions match the SDK.
- Shared packages export TypeScript source (`"exports": "./src/index.ts"`) and have no build step.
- Desktop uses Tailwind 4 (configured in `src/index.css`); mobile uses Tailwind 3 through NativeWind (`tailwind.config.js`). Do not copy config or version-specific syntax between them.
- `react-native-css-interop` is a direct dependency of mobile only because pnpm isolates packages. Keep its version equal to the one `nativewind` depends on.
- Every file under `apps/mobile/src/app` becomes a route. Mobile tests live in `apps/mobile/src/__tests__`.
- pnpm rejects package versions published in the last day and blocks install scripts. Pin the previous version, or decide the script in `allowBuilds`, rather than disabling the check.
- Add shadcn components with `pnpm dlx shadcn@latest add <name> --overwrite` from `apps/desktop` (without `--overwrite` it stops at a prompt), then install any import it left unresolved and run `pnpm format`.
- The desktop app's data is `~/Library/Application Support/com.konguito06.atlas/atlas.db`. Its schema lives in `packages/core/src/local/migrations.ts`: never edit a shipped entry, add a new one.
- Any change to what the data layer does goes in `createLocalAtlasData`, the `AtlasData` interface, the shared tests in `packages/core/test-support/data-contract.ts`, and the desktop fake in `apps/desktop/src/test/fakes.tsx`.
- The on-device driver pools connections, so do not rely on transactions or foreign keys across calls; keep each `execute` self-contained.
- Desktop code is grouped by feature in `apps/desktop/src/features/<feature>`. Screens take the Supabase client as a prop, so tests pass a fake one.
- Shared React hooks live in `@atlas/core`, which lists React and TanStack Query as peer dependencies.
- Task due dates and timetable times have no time zone: dates are `YYYY-MM-DD` strings, clock times are `HH:MM`, timetable times are minutes after midnight. Do not convert them through `Date` in UTC.
- The interface is English, so dates are formatted with `DISPLAY_LOCALE` from `@atlas/core`, never the device locale.
- An exam is a subject and a date; everything else on it is optional. A task may point at an exam (`Task.examId`), and that link is always optional: never require it, and never create tasks for an exam automatically. Deleting an exam keeps its tasks. Deadlines are computed (`deadlines()` in `packages/core/src/exams.ts`), not stored.
- A time block is an event with `taskId` or `examId` (decision 0005); it is on the calendar like any event, and deleting its task or exam keeps it, unlinked. Dragging lives in `features/schedule/time-grid.tsx` (`onMoveEvent`) and is saved by `use-move-event.ts`; dragging one date of a repeating event moves that date only.
- Outside calendars (decision 0011): `calendar_feeds` keeps each iCal link and what was last read; native `src-tauri/src/calendars.rs` downloads (reached through `CalendarAccess`), `readCalendar` in `packages/core/src/ics.ts` reads, `useCalendarSync` refreshes every 30 minutes. They join `scheduleDays` as kind `outside` and are never edited from ATLAS. The link is secret: never log it or send it to the assistant.
- The calendar is computed, not stored: `scheduleDays()` in `packages/core/src/schedule.ts` builds each date from timetables, events, exams and tasks. Anything new that has a date joins the calendar there. Only events are edited from the calendar; timetable entries, exams and tasks are shown and changed where they live. The month view leaves the weekly timetable out on purpose.
- An event has both a start and an end, or neither (all day). In SQL a CHECK that evaluates to NULL passes, so compare nullness explicitly, as the `events` table does.
- Journal (`packages/core/src/journal.ts`): one entry a day (`journal_entries`, keyed by date) in the document format, with an optional mood, shown in Documents. Stored content goes through `parseDocument` like any document. The assistant reads it (`read_journal`) only when a question needs it and treats it as data.
- Habits (`packages/core/src/habits.ts`): a habit and the dates it was done (`habit_checks`); streaks and the 30-day rate are computed, never stored. They live in Tasks & Exams (area `habits`) and on Home; the app keeps four sections.
- Goals (`packages/core/src/goals.ts`): a goal, an optional measure, and links to tasks, projects and habits (`goal_links`, listed by kind and id). Progress is computed by `goalProgress`. Deleting a task, project or habit leaves its goal links, which are ignored until it comes back (an undo restores the same id).
- Reminders (decision 0008): `reminder` (minutes before, or null) on events, tasks and exams; `remindersBetween` in `packages/core/src/reminders.ts` decides what is due, `useReminders` sends it every 30 seconds while the app is open, and `sent_reminders` makes each go once. Anything new with a time that should remind joins `remindersBetween`. Notifications are reached through `NotificationAccess` (desktop `src/lib/notification-access.ts`); default reminders are device preferences (`src/lib/reminder-defaults.ts`).
- Validation rules and their messages live in `@atlas/core` (`validateEvent`, `validateExam`, `validateTask`, `validateProject`, `validateTimetable`, `validateTimetableEntry`); forms call them and show the message. The database checks are a backstop.
- Screens read and write through the `AtlasData` interface from `@atlas/core`, never through a database client directly. Desktop tests use the in-memory fakes in `apps/desktop/src/test/fakes.tsx`.
- In `packages/core`, unit tests sit next to the code in `src/` (`pnpm test`); tests that need the local database live in `tests/` (`pnpm db:test`).

## Document editor

- The editor (Tiptap, set up in `apps/desktop/src/features/documents/editor/extensions.ts`) may only produce what the document format in `packages/core/src/document.ts` allows. Enabling a new block or mark means changing both, plus `docs/decisions/0001-document-format.md`.
- Editor output goes through `fromEditorJson` before saving; stored content goes through `parseDocument` before opening. Never save or open raw JSON.
- `documentToPlainText` is the text that search reads; the assistant reads and writes Markdown through `documentToMarkdown` and `markdownToDocument` (`document-markdown.ts`), whose output always goes through `parseDocument`. Keep all three working for every block and mark.
- The library logic is in `packages/core/src/library.ts`. Every document has a `type`: `"text"` (a note) or `"file"` (an imported file, with `file` describing it). Imported files are copied into `files/` beside the database by native code (`src-tauri/src/files.rs`), reached through the `FileAccess` interface (`packages/core/src/files.ts`, desktop `src/lib/file-access.ts`); the web view only ever handles stored names, never paths on the Mac. A PDF's text is extracted with pdf.js on import and stored on the document for search and the assistant. New document makes a note and Import file… adds files; the library filters by type (Notes, Files). A new kind of document (spreadsheet, presentation, code) is added to `DOCUMENT_TYPES` together with its own editor and its own versioned content format.
- Starring or filing a document goes through `organizeDocument`, which leaves `updatedAt` alone: organising is not editing. Deleting a folder keeps its documents.
- Links between documents and tasks, events and exams are in `packages/core/src/links.ts` and the `document_links` table. Deleting a task, event, exam or a document for good removes its links and nothing else; a trashed document's links are hidden and come back with it. Anything that deletes one of those must keep it that way, and an assistant undo must put the links back.
- Deleting a document moves it to the trash (`trashDocument`); only `deleteDocumentForever` and `emptyTrash` remove it for good, and only from the trash. `listDocuments` and `listDocumentTexts` leave trashed documents out, so search, Home and the assistant never see them. `useTrashCleanup` deletes what has been in the trash longer than `TRASH_RETENTION_DAYS` (decision 0006). Auto-delete (`autoTrash` on a document, rule in `auto-trash.ts`, run by `useAutoTrash`) counts only linked events; restoring a document switches it off.
- In tests the simulated browser cannot type into the editor. Reach the editor instance through the element (`surface.editor`) and use its commands, as `document-editor.test.tsx` does.

## Look and feel

- The target is a calm, Apple-inspired Mac app (macOS, Notion, Linear, with a subtle Jarvis feel around the assistant): minimal, careful type and spacing, smooth but restrained motion, full keyboard use, reduced-motion respected. Avoid heavy gradients, neon and HUD effects, and dashboard clutter. On Home only the day's surface is a card (`rounded-2xl border bg-card shadow-card`); every other part, on Home and on list and editor pages, is set apart with a small heading, a hairline and space. See `docs/decisions/0007-polar-design-and-atlas-ai-mode.md`.
- Motion uses the tokens in `index.css` (decision 0013): `--motion-*` durations, `ease-spring` by default, `ease-pop` only for small things switched on, `atlas-enter` and `atlas-stagger` for arrivals. No literal durations or curves in new code, and every animation has a reduced-motion equivalent.
- Colours come in two layers in `apps/desktop/src/index.css`: the palette (Polar White, Glacier Blue, Racing Red, ink, slate for the light theme; the six Midnight steps for the dark one; `--atlas-*`) and the roles built from it. Components use only roles (`bg-background`, `bg-card`, `bg-surface`, `text-muted-foreground`, `text-link`, `bg-signal`, `shadow-card`), never a hex value or a palette colour. Light is "Polar", dark is "Midnight" (decision 0012), each with its own palette. See decisions 0003, 0007 and 0012.
- The theme is `data-theme="light"` or `"dark"` on `<html>`, set from the Appearance setting (`src/lib/appearance.ts`); there is no `.dark` class and no media query. Tailwind's `dark:` variant follows it. Check any visual change in both themes.
- Deep glacier (`primary`) is for what can be pressed, glacier blue (`accent`) for what is selected, and red (`signal`) only for emphasis: "now", today, alerts, the selected section's marker, favourites and small assistant details, never large areas (60/30/10). Small links use `text-link`. Errors use `destructive`. Hover is `hover:bg-foreground/6`, so it never looks like a selection.
- Titles, dates and key figures use `font-heading` (the system serif); everything else is the system sans.
- Tick boxes get the `atlas-check` class; the platform's own box ignores the theme.
- Feature folders keep their older names: Home is `features/today`; Schedule is `features/schedule`, with the timetable editor still in `features/timetable`.
- Navigation goes through one function in `features/workspace/workspace-screen.tsx`, `go(destination)`, with a `Destination` (`features/workspace/destination.ts`): a section plus, optionally, the area or the single item to open. A screen that can be linked into takes `initial…` props for that. Do not add separate navigation state.
- Quick capture (decision 0010): `parseCapture` in `packages/core/src/capture.ts` reads a line by fixed rules, never by the assistant; the global shortcut is registered in `src-tauri/src/capture.rs` and heard through `useGlobalCapture` (`src/lib/capture-shortcut.ts`). Add new phrasings with a case in `capture.test.ts`.
- Search logic is `packages/core/src/search.ts`. Anything new that should be findable gets a kind in `buildSearchEntries` and a destination in `features/command/command-palette.tsx`. Matching ignores case and accents.
- The sidebar has an expanded and a compact mode. Every item keeps its `aria-label` in both, and compact items get a `Tooltip`. A new page is added to the lists in `features/workspace/sidebar.tsx`.
- Preferences about the device (appearance, sidebar mode) go through `usePreference` in `src/lib/preferences.ts`, not the workspace database.
- The window has no title bar. Elements with `data-tauri-drag-region` at the top of the sidebar and main area drag the window, so keep interactive content below the first 2rem.

## Assistant

Read `docs/decisions/0004-assistant-with-the-users-own-key.md` before changing any of this.

- The assistant is Atlas (`features/assistant/assistant-panel.tsx`), a full-window mode opened from the sphere on Home, the sidebar or ⌘J; the conversation is kept by the workspace. The sphere is particles on a canvas (`features/assistant/particle-sphere.tsx`, wrapped by `atlas-sphere.tsx`); it is the one place glow is allowed. Its `status` (idle, listening, thinking, responding) decides how it moves, `open` sends fragments onto three orbital rings, `grow` sizes it (particles grow with it), `pulse` flares it, and `interactive` makes it follow the cursor. Opening and closing are one mirrored sequence timed by the constants at the top of `assistant-panel.tsx` (decision 0013).
- It answers with Google Gemini (decision 0009) through its OpenAI-compatible endpoint, using the user's own API key. Gemini's thought signatures on tool calls (`ToolCall.extra`) must travel back with each call. The key lives in the macOS keychain and is read only by native code (`src-tauri/src/assistant.rs`), which also makes the requests. Never pass the key to the web view, log it, or store it anywhere else.
- Layers, all in `packages/core/src`: `assistant.ts` (interfaces), `assistant-tool.ts` (what a tool is, and lookups the tools share), `assistant-tools.ts` (the tools that read, and the full list) with `assistant-tools-documents.ts`, `assistant-tools-tasks.ts`, `assistant-tools-schedule.ts`, `assistant-tools-planning.ts` and `assistant-tools-briefing.ts` (the tools that change things, by area; planning places a whole plan as one change, briefing reviews a day and moves tasks as one change), `assistant-engine.ts` (the tool loop, provider-neutral through `ChatModel`), `openai.ts` (OpenAI's chat format, which Gemini accepts). The desktop glue is `apps/desktop/src/lib/assistant-access.ts`.
- A new ability is a new tool: a Zod input schema, a `run` over `AtlasData`, and, if it changes anything, a `summary` in plain words, which makes the engine ask the person first, and a call to `context.onUndo` with how to put things back, which the panel offers as Undo. Never let a tool that changes data run without a `summary`, and never give the model a way around `AtlasData`. Add every new change tool to the undo cases in `assistant-tools.test.ts`, which checks that undo restores the workspace exactly.
- Never add canned or hardcoded answers. Tests script a fake model (`assistant-engine.test.ts`) or a fake engine (`assistant-panel.test.tsx`); nothing in the test suite calls Gemini.
- Screens ask Atlas for something (Plan my day, the briefing) through an `onAskAtlas` prop that the workspace passes only while the assistant is connected, so those buttons are absent without a key.
- With no key saved the panel says "Not connected yet" and its input is disabled. The microphone button is present and disabled until voice exists.
- After changing `src-tauri`, run `cargo check` there (see the note on `cargo` under Commands).

## Server database (parked)

- After any schema change run `pnpm db:reset` and `pnpm db:types`. Two migrations generated in the same second get the same timestamp: rename the second file and its `tag` in `supabase/migrations/meta/_journal.json`.
- Tables and columns are defined in `packages/db/src/schema.ts`. Policies, grants, functions and triggers are hand-written SQL migrations. Never edit a migration that has been applied; add a new one.
- Access is deny-by-default. A new table or column is unusable by clients until a migration grants the privilege (inserts and updates are granted per column) and a policy allows the row.
- Every change to access rules needs a test in `packages/db/tests/rls.test.ts`, run with `pnpm db:test`.
- Policies check membership through the `private.current_user_*` functions. Querying `workspace_members` directly inside a policy recurses.
- Workspaces are created only through the `create_workspace(name)` function, which also makes the caller the owner.
- Apps reach the database through supabase-js with the publishable key. The secret key and direct Postgres connections (Drizzle queries) are server-only.

## Architecture rules

- Business logic and data models are shared between the apps. Never duplicate backend business logic.
- UI components are platform-specific. Never build mobile screens in a WebView, and never force desktop components into mobile layouts.
- Documents use one unified JSON schema across both apps. Never store a whole document as unstructured HTML.
- Organize code by feature (modular, feature-based architecture).
- The database is designed for multi-user workspaces, with strict Row Level Security.
- AI API credentials stay out of the interface code: on a server, or, for the user's own key on desktop, in the keychain behind native code (decision 0004). Never expose database administrative credentials to a client.
- Design offline-first. Synchronization must use explicit conflict resolution.
- Avoid unnecessary dependencies.
- No fake buttons or non-functional features. Everything that ships is implemented and tested.

## Workflow

Work incrementally: one feature at a time, never every feature at once. For each feature:

1. Understand the requirements.
2. Identify the affected packages.
3. Define the data model.
4. Design the API.
5. Implement it.
6. Test desktop behavior, and mobile behavior once the feature exists there.
7. Verify synchronization and security.

Update the documentation whenever an architectural decision changes. `README.md` documents every user-facing detail of the app (sections, behaviour, shortcuts, limits, data, the assistant's abilities) and how to develop it: update it in the same commit as any change to those.

## Commits

Make one small commit per feature or category of change, so each can be reviewed and reverted on its own. Push to `origin/main` once its checks pass.
