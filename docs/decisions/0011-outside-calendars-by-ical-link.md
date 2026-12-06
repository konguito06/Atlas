# 0011: Outside calendars are read from their iCal links

Status: accepted, 2026-12-06. The roadmap first planned to read them "through macOS"; the owner chose links instead.

## Context

Roadmap step 9: show Google and Apple calendars in ATLAS, read-only first. Two ways were weighed:

- **Through macOS Calendar (EventKit):** one permission, then every calendar the Mac has. But macOS grants calendar access only to a bundled app with a usage description, so it would not work under `pnpm dev:desktop`; it is Mac-only, and harder to build and test.
- **iCal links:** Google ("Secret address in iCal format") and iCloud (a public calendar's link) publish each calendar as an iCalendar file at a private URL. Works in development and on any future platform, needs no permission, and is plain text that tests can feed in.

## Decision

- Each calendar is a row in `calendar_feeds`: a name, its link, a colour, what was last read from it (as JSON), when, and the last error.
- **Native code downloads the link** (`src-tauri/src/calendars.rs`, `calendar_fetch`), since the web view cannot fetch other sites: https only (webcal:// is rewritten to https://), 30 seconds, at most 15 MB, and errors never contain the link. The web view reaches it through `CalendarAccess`.
- **Core reads the file** (`packages/core/src/ics.ts`, `readCalendar`) into the dates of its events in local time, from 60 days before today to a year after: UTC, zoned (TZID, through `Intl`) and floating times; all-day and multi-day events; repeats (daily, weekly on given days, monthly on a day or an nth weekday, yearly, with interval, count and until), cancelled dates (EXDATE) and changed dates (RECURRENCE-ID); cancelled events are left out. A zone the device does not know is read as local time.
- **Sync** (`calendar-sync.ts`, `useCalendarSync`): each calendar is downloaded when the app opens and every 30 minutes while it is open, and on **Refresh now**. A failed download keeps what was read before and shows why.
- **Read-only everywhere:** the calendar computes their dates into `scheduleDays` as a new kind, `outside`, drawn with a dashed edge in the calendar's colour and never opened or dragged. Home's schedule lists today's. The assistant reads them in `get_schedule`, and `find_free_time` and `plan_time_blocks` plan around them; it cannot change them.

## Consequences

- The link is a secret: anyone with it can read that calendar. It is kept only in the database on this Mac, typed into a hidden field, and never sent to the assistant or written to a log.
- Changes made in Google or iCloud reach ATLAS within half an hour (Google itself may take a few hours to update the iCal file).
- Outside events have no reminders, links to documents or search in ATLAS; their own app reminds about them.
- Adding events to an outside calendar would need each provider's API and an account sign-in; not planned while ATLAS is local and single-user.
