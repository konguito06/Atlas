# 0008: Reminders, sent by the app while it is open

Status: accepted, 2026-12-06

## Context

A planner that never nudges its owner is a list. ATLAS needed reminders for events, tasks and exams. It has no server, so there is nothing that could send a reminder from elsewhere, and the desktop app is the only device.

## Decision

- **A reminder is a number of minutes before something**, stored on the event, task or exam (`reminder`, null for none), from "at the time" to two days before. A task or exam with no time, and an all-day event, count from 09:00 on their day. Every date of a repeating event has its own reminder; finished tasks have none.
- **ATLAS sends them itself, as macOS notifications, while it is open.** It looks every 30 seconds (`useReminders`), works out what fell due since it last looked (`remindersBetween` in `packages/core/src/reminders.ts`), and shows each through Tauri's notification plugin. When it opens it also sends what fell due in the last hour.
- **Each reminder is sent once.** It has a key naming the item, the date and the setting; sent keys are kept in the `sent_reminders` table, so neither a restart nor two checks can send one twice. Changing an item's reminder makes a new key, which is sent at its new time.
- **Nothing is sent unless notifications are allowed.** Settings asks for them and says where to turn them on if macOS refused. Reminders that fall due while they are not allowed are not saved up.
- **New events and exams start with a default reminder** (15 minutes and 1 day before), set in Settings and kept on this Mac. Tasks start with none.
- The assistant can set and remove reminders, with the same approval and undo as anything else.

## Consequences

- **Reminders do not arrive while ATLAS is closed.** Ones missed more than an hour ago are not sent late. Keeping ATLAS running in the menu bar, or scheduling notifications with the system ahead of time, would lift this; either is a later decision.
- The phone app, when it exists, will schedule its own notifications with iOS, which can deliver them while the app is closed. The same `remindersBetween` rule tells it what to schedule.
