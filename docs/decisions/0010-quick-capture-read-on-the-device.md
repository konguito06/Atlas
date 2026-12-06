# 0010: Quick capture is read on the device, with a global shortcut

Status: accepted, 2026-12-06.

## Context

Roadmap step 8 asks for adding a task or an event from anywhere, in plain language ("dentist next Tuesday 3pm"). Two questions: who reads the line, and how it is reached from other apps.

## Decision

- **The line is read by fixed rules in `packages/core/src/capture.ts`** (`parseCapture`), not by the assistant. It is instant, works offline and without a key, costs nothing against Gemini's limits, and sends nothing anywhere. What it was read as is shown while typing, and the person can switch between task and event before adding. Anything the rules cannot read stays in the title, so nothing is lost. A line the rules read wrongly is fixed in the box or afterwards; the assistant remains the way to add something in free conversation.
- **Rules:** a time makes an event (an hour long unless it says "for 30 min" or gives a range); a date alone, or "due" / "by", makes a task (with a due time if one is given); "!" or "!high", "!medium", "!low" set a task's priority. Dates are local and day-first ("1/12" is 1 December), weekday names mean the coming one (never today), a date that has passed this year means next year, and a time with no date that has passed today means tomorrow. A captured event starts with the default event reminder.
- **Control-Option-Space** is registered system-wide by native code (`src-tauri/src/capture.rs`, tauri-plugin-global-shortcut). Pressing it brings the ATLAS window forward and opens quick capture; the web view only hears that it was pressed (`atlas://capture`). The same keys work inside the app, and ⌘K offers Quick capture. If another app already holds the shortcut, ATLAS runs without it.

## Consequences

- Quick capture needs ATLAS to be running; with the window closed but the app open it comes back. A menu-bar mode, which would also let reminders arrive with the window closed, is still to come (step 4).
- The rules read English only, like the rest of the interface.
- The shortcut is fixed; making it a setting can come later if it clashes with another app.
