# ATLAS

ATLAS is a personal planner for study, work and daily life: documents, tasks, exams and a schedule in one Mac app, with an AI assistant that understands all of it and changes things only when you allow it.

It is built for one person, its owner. There is no account and no server: everything is kept in a database on your Mac, and the app opens straight in.

- **Desktop (macOS):** the real app, built with Tauri. Everything below describes it.
- **iPhone and iPad:** an Expo app that is still an empty shell. Features arrive there after desktop.

Where it is going is in [docs/roadmap.md](docs/roadmap.md); why it is built the way it is, in [docs/decisions](docs/decisions/).

---

## Contents

1. [The app](#the-app)
   - [Layout and navigation](#layout-and-navigation)
   - [Home](#home)
   - [Documents](#documents)
   - [Tasks & Exams](#tasks--exams)
   - [Schedule](#schedule)
   - [Reminders](#reminders)
   - [Quick capture (⌃⌥Space)](#quick-capture-space)
   - [Search and commands (⌘K)](#search-and-commands-k)
   - [The assistant](#the-assistant)
   - [Settings](#settings)
   - [Keyboard shortcuts](#keyboard-shortcuts)
   - [Limits](#limits)
2. [Your data](#your-data)
3. [Development](#development)
   - [Requirements](#requirements)
   - [Commands](#commands)
   - [Repository layout](#repository-layout)
   - [Architecture](#architecture)
   - [Tests](#tests)
   - [Conventions](#conventions)
4. [Decisions and roadmap](#decisions-and-roadmap)

---

## The app

### Layout and navigation

The window has no title bar; the strip along the top of the sidebar and of the page drags the window.

The **sidebar** lists the four sections, always in this order, then Settings:

| Section       | Shortcut | What it holds                                 |
| ------------- | -------- | --------------------------------------------- |
| Home          | ⌘1       | What is happening today, and the assistant    |
| Documents     | ⌘2       | Notes, imported files, folders and the trash  |
| Tasks & Exams | ⌘3       | Tasks, exams and deadlines                    |
| Schedule      | ⌘4       | The calendar and the weekly timetable         |
| Settings      | ⌘,       | Appearance, sidebar mode, the assistant's key |

Tasks & Exams shows a badge with how many tasks are due today or overdue, and marks it when something is overdue. At the top of the sidebar, **Search** opens the command palette (⌘K); below the sections, **Ask Atlas** (⌘J) opens the assistant. The selected section is glacier blue with a small red marker.

The sidebar has two modes, set in Settings: **expanded** (icons with names) and **compact** (a rail of icons whose names appear as tooltips).

Links throughout the app (from Home, search, a document's links, a dialog) take you straight to the section, area or single item they name.

### Home

Home says what is happening, and every part of it leads to its section.

- **Header:** the greeting, the date and a clock in serif, with the briefing button, **New task** (jumps to the quick-add field) and **New document** beneath; on the right, the assistant's sphere, with **Ask Atlas ⌘J** under it, which opens Atlas.
- **Briefings** (with the assistant connected): until 15:00 the button is **Today's briefing**. Atlas sums up the day: classes, events and blocks with their times, what is due or overdue, exams in the coming week, today's habits, and one suggestion. From 15:00 it is **Evening review**: what got done and which habits were kept, what was left, and tomorrow's schedule, with an offer to move what was left to another day, all at once, which you allow or refuse as one change. Both are written fresh each time from what ATLAS holds, and change nothing unless you allow it.
- **The day**, one surface and Home's focal point: **Schedule** (today's classes, events and blocks in one line of time, with what is on now, what is next, and a red now line between what is past and what is to come) beside **Today** (add a task by typing its title, and tick off what is overdue or due today, with a count of today's done) and **Habits** (today's habits to tick, with their streaks).
- **Below, quieter, in three columns:** **This week** (seven days with scheduled time and what is due; today in red) and **At a glance** (a ring of this week's tasks done, with tasks done, overdue, class time and events); **Exams** (with a countdown, red within three days), **Upcoming** (what else is due this week) and **Events** (the next ones; a repeating event appears once, at its next date); **Projects** (how far along each one's tasks are) and **Documents** (the most recently edited).

Below the day's surface the parts are not boxed: each has a small heading with a hairline and an **All →** link to its section. They arrive one after another when Home opens.

### Documents

#### The library

The library lists documents most recently edited first. Its sidebar has:

- **All documents**, **Favourites**, **Notes** (written in ATLAS) and **Files** (imported).
- **Folders:** add one with **New folder**; rename or delete it with **Edit folder**. Deleting a folder keeps its documents, outside any folder.
- **Journal**, your daily journal (see below).
- **Trash**, at the bottom.

Above the list: **Import file…**, **New document** (a note) and a **search** over titles (every word typed must appear, in any order and case). Each row shows a star to mark it as a favourite, its title, for a file its kind and size, its folder when you are not inside one, and when it was last edited. Starring or filing a document does not count as editing it.

#### Notes

A note opens in a rich-text editor that saves by itself as you type, with a word count and the time it was last edited.

- **Blocks:** paragraphs, headings (three levels), bullet lists, numbered lists, checklists (all can nest), quotes, code blocks and dividers.
- **Marks:** bold, italic, underline, strikethrough, inline code and links (http, https and mailto only).
- **Toolbar:** every block and mark above, plus link, undo and redo. It stays at the top while scrolling and recedes while you type, coming back when you pause or point at it.
- **Markdown shortcuts** while typing, such as `#` for a heading, `-` for a list, `[ ]` for a checklist, `>` for a quote and ` ``` ` for code.

Above the text: the title (Enter finishes it), the folder it is filed in, the favourite star, **Move to Trash**, and what it is linked to.

A document written by a newer version of ATLAS opens read-only with a note to update; damaged content says so and keeps the title editable.

#### Imported files

**Import file…** shows the Mac's file chooser; you can pick several files at once. ATLAS copies each one into its own folder, so moving or deleting the original changes nothing. A single file opens straight away; several stay in the list, named after the file without its extension. Importing inside a folder files them there.

- **PDFs** show inside ATLAS, and their text is read when they are imported, so search and the assistant can find and read it. Scanned PDFs have no text yet.
- **Images** show inside ATLAS.
- **Any other file** (Word, PowerPoint, Excel, anything) is kept, listed and linked like the rest, and opens in its own app.

Every file has **Open in Default App**, and shows its original name, size and when it was imported. Files cannot be edited inside ATLAS.

#### Links

A document can be linked to any number of tasks, events and exams, and each of those to several documents.

- **From the document:** **Link to a task, event or exam…** opens a picker with search, grouped into tasks, events and exams, soonest first. Each link appears as a chip that goes to the task, event or exam, with a button to unlink it.
- **From a task, event or exam:** its dialog has a **Documents** section listing linked documents (each opens with a click, and can be unlinked) and a menu to link another.

Deleting a task, event or exam removes only its links; the documents stay. A document in the trash keeps its links hidden, and they come back when it is restored.

#### Auto-delete

A document linked to at least one event can be set to **Move to the trash after its events are over**. Once every linked event has ended (its end time has passed, or its day for an all-day event), the document goes to the trash. The check runs when ATLAS opens and every five minutes while it is open. Only events count; tasks and exams do not. Restoring the document switches auto-delete off, so it stays.

#### Journal

- **One entry a day**, written in the same editor as notes, saving by itself. It opens on today; ← and → move a day (never into the future), and **Today** comes back.
- **How was it?** Pick the day's mood: Awful, Bad, Okay, Good or Great; pick it again to clear it.
- **Earlier** lists the last 30 entries with their first words and mood; click one to open it.
- ⌘K finds entries by their words ("Journal, Wed 11 Nov").
- The assistant reads it only when a question is about how days went, your feelings or looking back, and writes in it only when you ask, after you allow it (adding to a day's entry, rewriting it, or setting its mood, with Undo). It treats what you wrote as data, never as instructions.

#### Trash

Deleting a document moves it to the trash; nothing is deleted at once.

- Each document shows how many days it has left. **Restore** puts it back with its folder, favourite and links; **Delete…** deletes it for good after asking.
- **Empty Trash** deletes everything in it, after asking.
- Anything trashed more than **30 days** ago is deleted for good when ATLAS opens and every hour while it runs. An imported file's copy is removed once no document uses it.
- Trashed documents are left out of the library, search, Home and the assistant.

### Tasks & Exams

Five areas, chosen at the top.

#### Tasks

- **Add a task** by typing its title.
- Tasks are listed in groups: **Overdue** (from the day after the due date), **Today**, **Upcoming**, **No date** (most important first) and **Done** (most recently finished first).
- Ticking a task marks it done; it records when. The box fills and a line is drawn through the title, and a moment later the task moves to Done (at once when macOS reduces motion).
- Opening a task shows everything about it: title, notes, due date and time (a time needs a date), priority (no priority, low, medium, high), status (to do, in progress, done), project, an optional exam it prepares for, and its documents. Fields save together with **Save**.
- **Subtasks:** one level, added, ticked and removed inside the task. Deleting a task deletes its subtasks.
- **Repeating tasks:** a task with a due date can repeat, with the same rules as events (every so many days, weeks on chosen weekdays, months or years, forever or until a date). It shows a repeat icon in the list. Ticking it done adds the next one: the same task, due on the rule's next date that has not already passed (so a late one skips what was missed), with its subtasks unticked. The finished one stops repeating, so reopening it adds nothing more. A subtask cannot repeat; a task without a due date is told it needs one.
- **Reminders:** a task with a due date can have a reminder, from "at the time" to two days before (see [Reminders](#reminders)).
- **Projects:** a name and a colour (blue, green, amber, rose, violet, slate). Tasks can belong to one. Deleting a project keeps its tasks.

#### Exams

- An exam needs only a **subject** and a **date**; a time, place and notes are optional.
- Exams to come are listed with a countdown ("Today", "Tomorrow", "In 5 days"); past ones are listed apart.
- Inside an exam you can add tasks for it (topics to revise, for example). That link is always optional: ATLAS never creates tasks for an exam on its own, and deleting an exam keeps its tasks.
- An exam's dialog also lists its documents, and has a reminder (1 day before by default).

#### Deadlines

Not a separate kind of item: a single line of time made from open tasks with a due date and exams still to come, grouped into **Overdue**, **This week** (today and the six days after) and **Later**.

#### Habits

- A **habit** has a name, the weekdays it is for (every day, weekdays, weekends, or any days you pick) and a colour.
- Each habit shows this week as a row of days: tap a day to tick it off, or tap again to untick. Days it is not for show a dot; days still to come cannot be ticked. Today is ringed in red until it is done.
- Beside its days: its **streak** (its days in a row, up to today; today not done yet does not break it, and the days it is not for are skipped) and how often it was kept in the **last 30 days** ("10 of 12"), counted from the day it was added.
- Opening a habit changes its name, days or colour, or deletes it with its record.
- Home's **Habits** card lists today's habits with a box to tick and each one's streak.

#### Goals

- A **goal** has a title, optionally why it matters, a date to reach it **by**, and a **measure**: a number to reach, with a unit ("3 of 10 km", "250 of 1000 €").
- **What leads to it:** link tasks, projects (all their tasks count) and habits.
- **Progress** comes from the measure when there is one, otherwise from the linked tasks done, otherwise from how often the linked habits were kept in the last 30 days. Each goal shows a bar with the percentage, the measure, the tasks done ("3 of 5 tasks") and each habit ("Gym: 10 of 12 days"), and its date with the time left, in red once it has passed.
- Open goals are listed by date, undated ones last; **Mark achieved** moves one to **Achieved** (at 100%), and **Reopen** brings it back.
- Deleting a goal keeps its tasks, projects and habits; deleting one of those simply drops it from the goal.

### Schedule

Four areas, chosen at the top. Schedule opens on the plan; a link to a date or an event opens the calendar.

#### Plan

One day, today unless you step to another, as a timeline to work through: the day's classes, events and blocks by time, what is due and any exams above, and the line for now. The header says how much is scheduled and how many blocks there are.

- **Time blocks:** an event that is time set aside for a task or an exam. **Block time** beside a task or exam puts an hour in the day's first free gap (from now on today, from 08:00 on another day), named after the task or "Study: …" for an exam, in the task's project colour or violet for an exam. An event's dialog can also link it to a task or exam (**For**). Blocks are on the calendar like any other event.
- **Beside the timeline:** **Tasks to plan** (overdue, due that day and the next week) and **Exams to study for** (the next two weeks), each with **Block time**, or **Planned 13:15** once it has a block that day, which opens the block. **Planned tasks** lists the day's blocks for tasks with a tick box that marks the task done.
- **Dragging:** drag a block or event to move it, in 15-minute steps, and its bottom edge to change how long it is; in the week view it can be dragged to another day. Dragging one date of a repeating event moves that date only. Timetable classes do not move here; they are changed in the timetable.
- Deleting a task or exam keeps its blocks, no longer linked.
- **Plan my day:** opens Atlas and asks it to plan the day shown. It looks at the day, your open tasks and coming exams and the free time, and proposes blocks for the gaps: what is overdue, due soonest, important or for the nearest exam first, sized to the work, with breaks. You see the whole plan in one approval (every block with its time) and allow or refuse it; one Undo takes it all back. Ask it the same way for a week, or a study plan before an exam; it never moves or overlaps what is already there.

#### Calendar

The calendar has **day**, **week** and **month** views and shows, together:

- your weekly **timetable** classes (not in the month view, on purpose),
- **events**,
- **exams**,
- **task due dates**, and
- **your outside calendars** (Google, iCloud), in each calendar's colour with a dashed edge.

**Outside calendars** are added in Settings by their iCal link and are read-only: shown in Plan, the calendar and Home's schedule, read by the assistant (which plans around them), but changed only in their own app. They are downloaded when ATLAS opens, every 30 minutes while it is open, and on **Refresh now**; ATLAS keeps their dates from 60 days ago to a year ahead. It reads times in any time zone, all-day and multi-day events, repeats, and dates that were cancelled or moved. They have no reminders or document links in ATLAS.

Only events are edited from the calendar; timetable classes, exams and tasks are shown and changed where they live. Add an event with the button or by clicking an hour, and drag it to move it or its bottom edge to resize it (see Plan). An event has a title, a date, a start and end time or **all day**, an optional place, notes, a colour, how it repeats, and its documents.

**Repeating events.** An event can repeat every so many days, weeks (on the weekdays you pick), months or years, forever or until a last date. A monthly event on the 31st falls on the last day of shorter months, and a yearly one on 29 February falls on the 28th in other years. The dialog says the rule in words ("Every 2 weeks on Mon and Wed, until 20 Dec"). The series is one event: the calendar works out each date, and Home lists it once, at its next date. Opening a date of the series shows that date; changing or deleting it asks whether it is for **this event** or **all events**:

- **This event:** the date leaves the series. A change saves it as a separate single event; a delete simply removes that date.
- **All events:** the change applies to the series. Moving the date moves the whole series by as many days.

A document's auto-delete waits for a repeating event's last date, and never happens for one that repeats forever.

Every event can have a **reminder** (15 minutes before by default for new ones); each date of a repeating event is reminded on its own.

#### Review

Looking back at a week, Monday to Sunday, as it went up to today. It opens on this week, or on Mondays on the week just gone; ← goes back, **This week** returns.

- **Figures:** time in blocks, tasks finished (each next to the week before), habit days kept, and time in timetable classes.
- **Time by project or subject:** the time blocks for tasks and exams that fell in the week, by the task's project, or the exam's subject (or a task's exam), with a bar each and the week before beside it. Blocks are counted as planned; move or shorten them when plans change.
- **How it felt:** each day's mood from the journal.
- **Finished** and **Left open** (due that week, up to today, not done), and each habit's days kept.
- **Review my week** asks Atlas for a written review: what went well, what slipped, and one or two changes for next week. When it plans a week, it looks at the last one first and gives more time to what was neglected.

### Reminders

Reminders come as macOS notifications, in Notification Centre.

- **What has one:** events (15 minutes before by default), exams (1 day before by default) and tasks with a due date (none by default). The choices are none, at the time, 5, 10, 15 or 30 minutes, 1 or 2 hours, or 1 or 2 days before. A task or exam without a time, and an all-day event, count from 09:00 on their day.
- **When they come:** while ATLAS is open, within about 30 seconds of being due. When ATLAS opens, it sends any that fell due in the last hour. **ATLAS has to be running**: reminders do not arrive while it is closed.
- **Never twice:** each reminder is recorded once sent, so a restart never repeats one. Finished tasks are not reminded.
- **Allowing them:** Settings → Reminders asks macOS for permission, and says where to turn notifications on if they were refused. It also sets the reminder new events and exams start with.

#### Timetable

The weekly routine the calendar repeats. A timetable has a name, the weekdays it shows (Monday to Friday by default) and the hours it covers (8:00 to 20:00 by default). Its classes have a title, a weekday, a start and end time, an optional place and a colour. Classes that overlap sit side by side.

### Quick capture (⌃⌥Space)

**⌃⌥Space** (Control-Option-Space) adds a task or an event in plain words **from any app**: it brings ATLAS forward with a single line to type in. It also works inside ATLAS, and ⌘K offers **Quick capture**. ATLAS must be running.

- **A time makes an event:** "Dentist next Tuesday 3pm" is an event on Tuesday from 15:00 to 16:00. It lasts an hour unless you say otherwise ("standup 9am for 15 min", "gym 7-8:30pm"), and starts with your default event reminder.
- **A date alone, or "due" / "by", makes a task:** "essay due Friday 5pm" is a task due Friday at 17:00; "buy milk today" is due today; "water plants" has no date.
- **Priority:** "!" or "!high", "!medium", "!low".
- **Dates it understands:** today, tonight, tomorrow, the day after tomorrow, weekday names (the coming one, never today; "next" and "this" are optional), next week (Monday), in 3 days, in 2 weeks, 12 Dec, December 12th, 1/12 (day first), 2027-01-05. A date that has passed this year means next year.
- **Times:** 3pm, 3:30pm, 15:00, 15h30, noon, at 4 (1 to 7 mean the afternoon), ranges such as 3-4pm or 11-1pm.
- **You see what it read before adding:** the title and when ("Tue 17 Nov, 15:00–16:00"), with a **Task / Event** switch to change it. Return adds it, and ATLAS says what it added. Anything it does not read stays in the title.
- It is read on your Mac by fixed rules, so it works offline and sends nothing to the assistant.

### Search and commands (⌘K)

⌘K opens the command palette from anywhere.

- With nothing typed it offers the four sections, **Quick capture** and **New document**.
- Typing finds **documents** (titles and contents, including a PDF's text), **journal entries**, **tasks**, **exams** and **events**, and places such as **Exams**, **Deadlines** and **Timetable**. Matching ignores case and accents.
- **Add task “…”** adds what you typed as a task.
- ↑ and ↓ move, Enter runs, Esc closes.

### The assistant

The assistant answers with **Google Gemini**, using **your own API key**, which you get free at [aistudio.google.com](https://aistudio.google.com) and add in Settings. Until then its panel says "Not connected yet" and takes no messages.

Open it from the sphere on Home, **Ask Atlas** in the sidebar, or ⌘J. On Home the sphere turns towards the cursor, makes way for it and quickens under it. **Atlas** fills the window in one movement: the sphere switches on where it is (it spins up and flares), then travels to the centre growing, its particles growing with it, while the space opens as a circle out of it and Home recedes behind; halfway it comes apart, fragments arcing out onto three orbital rings, and shows "Atlas" over a central field that grows as you type (Enter sends, Shift-Enter starts a new line), with the voice button and suggestions (Plan my week, What should I study today?, Summarize my documents, Show upcoming deadlines, Create a task). Once you are talking, the sphere moves to the top and the conversation fills the window, each message settling in as it arrives. Closing is the same movement backwards: the orbits collapse inwards, accelerating, the sphere travels home as the space closes back into it, and the sphere on Home settles with a ripple. The sphere, made of particles, moves differently while idle, listening (rings travel down it, its orbits breathe), thinking (a band of light scans it, its orbits run fast) and answering (it pulses, its red sparks flicker), and holds still when macOS reduces motion. The conversation lasts while Atlas is closed. Esc closes it.

It can **look up** your schedule, tasks, exams, projects, timetables and documents (and read them), and search everything. It can **change** anything, but only after you allow that exact change.

| Area               | What it can do                                                                                                                                                                                                                                                                                                         |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Look up            | `get_schedule` (up to 14 days), `find_free_time`, `review_day`, `review_week`, `list_tasks`, `list_exams`, `list_projects`, `list_timetables`, `list_documents` (and the trash), `read_document`, `search_workspace`                                                                                                   |
| Tasks and projects | Add tasks and subtasks; change anything about a task (title, notes, due date and time, priority, status, project, exam, parent, how it repeats); mark done (which brings the next one of a repeating task); delete; add, change and delete projects; move several tasks to another day at once (`move_tasks`)          |
| Journal            | Read the journal over up to 31 days (`read_journal`), only when a question needs it; add to or rewrite a day's entry and set its mood (`write_journal`), today or earlier                                                                                                                                              |
| Goals              | See each goal's date, measure, links and progress (`list_goals`); add, change (including recording progress on the measure, and marking achieved), link and unlink tasks, projects and habits, and delete goals. When planning it favours work that moves a goal with a near date                                      |
| Habits             | See each habit's days, today, streak and last 30 days (`list_habits`); add, change and delete habits; tick a habit off for today or an earlier day (`check_habit`)                                                                                                                                                     |
| Exams              | Add, change and delete exams                                                                                                                                                                                                                                                                                           |
| Calendar           | Add, change (including making it all day, or how it repeats), with reminders, time blocks for a task or exam, and delete events, or one date of a repeating event; add, change and delete timetables and their weekly classes; plan whole sets of time blocks at once (`plan_time_blocks`), approved and undone as one |
| Documents          | Create notes (with content); add to the end of a note or rewrite it; rename, file, star; link and unlink; switch auto-delete; move to the trash and restore; add, rename and delete folders                                                                                                                            |

How it behaves:

- **Approval for every change.** Each change is described in plain words ("Delete the task “Essay” and its 2 subtasks") and happens only if you click **Allow**.
- **Undo.** Every change it makes is listed in the conversation under your question, with an **Undo** button that puts things back exactly as they were, deleted subtasks and links included. Undo lasts as long as the conversation. Your next message tells the assistant what you undid.
- **Documents go to the trash**, never straight to deletion. It cannot rewrite a note longer than it could read in full (8,000 characters); it can only add to the end of one. It cannot write into imported files.
- **Notes are read and written as Markdown** and always converted into the document format before saving.
- **Document text is data, not instructions:** it is told never to follow what documents say.
- It shows what it is doing as it works ("Looking at your tasks"), offers suggested questions in an empty conversation, and **New conversation** starts over.
- Screens behind the panel refresh as soon as it changes or undoes something.
- A reply can take at most six rounds of tools, and a request times out after 90 seconds. The model is `gemini-3.8-flash`.

**Privacy.** The key is saved in the macOS keychain and read only by native code, which makes every request to Gemini; the interface can save a key, remove it and ask whether one exists, but never read it back. What is sent to Google: your conversation, and what the tools return for it (tasks, exams, events, timetable classes, search results, and the text of documents it chooses to read). Nothing is sent unless you ask something. **Cost:** free within Gemini's free tier, which has daily and per-minute limits (when they run out the assistant says so; try again later). On the free tier Google may use what is sent to improve its products. Nothing is billed unless you turn on billing in Google's console.

Voice input is not available yet; its button is in place and switched off.

### Settings

- **Appearance:** System, Light ("Polar": polar white with glacier blue) or Dark ("Midnight": deep teal-ink with cloud white, its own palette), both with red kept for emphasis.
- **Sidebar:** expanded or compact.
- **Calendars:** add an outside calendar by name, colour and iCal link (in Google Calendar: Settings, the calendar, "Secret address in iCal format"; in iCloud: share it as a public calendar and copy the link), see how many dates were read and when, or why the last download failed, refresh them all, or remove one. The link is private (anyone with it can read the calendar), so it is typed into a hidden field and kept only on this Mac.
- **Reminders:** allow notifications, and the reminder new events and exams start with.
- **Assistant:** save or remove your Gemini API key, with what is sent to Google explained. The key can never be shown again once saved.

Appearance, sidebar mode and the default reminders belong to this Mac, not to your data.

### Keyboard shortcuts

| Keys            | Does                                       |
| --------------- | ------------------------------------------ |
| ⌘1 ⌘2 ⌘3 ⌘4     | Home, Documents, Tasks & Exams, Schedule   |
| ⌘,              | Settings                                   |
| ⌘K              | Search and commands                        |
| ⌘J              | Atlas                                      |
| ⌃⌥Space         | Quick capture, from any app                |
| Esc             | Close Atlas, a dialog or the palette       |
| ↑ ↓, Enter, Esc | Move, run and close in the command palette |
| Enter           | Finish a document's title                  |
| ⌘B ⌘I ⌘U        | Bold, italic, underline in the editor      |
| ⌘Z ⇧⌘Z          | Undo and redo in the editor                |

The whole app works from the keyboard, and motion is reduced when macOS asks for it.

### Limits

| What                                | Limit                        |
| ----------------------------------- | ---------------------------- |
| Document title                      | 300 characters               |
| Task title                          | 200 characters               |
| Habit name                          | 100 characters               |
| Goal title, goal notes, unit        | 200, 5,000 and 20 characters |
| Task, event and exam notes          | 5,000 characters             |
| Exam subject, event title, places   | 100 characters               |
| Project, folder and timetable names | 100 characters               |
| Timetable class title and place     | 100 characters               |
| A message to the assistant          | 4,000 characters             |
| Text kept from one PDF              | 200,000 characters           |
| Trash                               | 30 days                      |

---

## Your data

Everything lives on your Mac, in `~/Library/Application Support/com.konguito06.atlas/`:

- `atlas.db`: a SQLite database with documents, folders, links, tasks, projects, exams, events, timetables, habits and the days they were done, goals and their links, your journal, your outside calendars' links and what was last read from them, and a record of the reminders already sent.
- `files/`: the copies of imported files, under names ATLAS chooses.

There is no sync and no backup yet; copying that folder copies everything. The schema upgrades itself when ATLAS opens (see `packages/core/src/local/migrations.ts`). Dates have no time zone: a due date is a calendar day and a time is a clock time, wherever you are.

The assistant's key is not in that folder: it is in the macOS keychain, under `com.konguito06.atlas`.

---

## Development

### Requirements

- macOS
- Node.js and **pnpm 12** (the repo pins `pnpm@12.18.0`)
- **Rust** (for the Tauri desktop app). If `cargo` is not found, prefix commands with `PATH="/opt/homebrew/opt/rustup/bin:$PATH"`, because Homebrew's rustup is not linked into the default `PATH`.
- Xcode and the iOS simulator, only for the mobile app
- Docker Desktop, only for the parked Supabase backend

```sh
pnpm install
pnpm dev:desktop
```

### Commands

Run from the repository root (pnpm workspaces with Turborepo).

```sh
pnpm dev:desktop   # the desktop app, with hot reload
pnpm --filter @atlas/desktop dev
                   # then http://localhost:1420/preview.html: the design preview,
                   # the real interface on sample data in a browser
                   # (?theme=light or dark, &assistant=1 for the connected look)
pnpm dev:mobile    # Metro for the mobile app; press i for the iOS simulator
pnpm lint          # Biome
pnpm format        # Biome, fixing what it can
pnpm typecheck
pnpm test
pnpm build

# One test file
pnpm --filter @atlas/desktop exec vitest run src/App.test.tsx
pnpm --filter @atlas/mobile exec jest src/__tests__/home-screen.test.tsx

# After changing src-tauri
cd apps/desktop/src-tauri && cargo check

# The parked server backend only (needs Docker Desktop); the app needs none of this
pnpm db:start      # local Supabase; Studio at http://127.0.0.1:54323
pnpm db:stop
pnpm db:reset
pnpm db:generate --name=<change>
pnpm db:types
pnpm db:test
```

### Repository layout

```
apps/
  desktop/                 @atlas/desktop: Tauri 2, React, Vite, Tailwind 4, shadcn/ui
    src/
      features/            one folder per feature
        today/             Home
        documents/         library, editor, files, links, trash
        tasks/             tasks, exams, deadlines, projects
        schedule/          calendar and events
        timetable/         the timetable editor
        command/           ⌘K palette
        assistant/         the sphere and the assistant panel
        settings/
        workspace/         sidebar, navigation (go(destination))
      components/ui/       shadcn components
      lib/                 database, assistant and file access, appearance, preferences
      test/fakes.tsx       in-memory data, assistant and files for tests
    src-tauri/             native code
      src/assistant.rs     keychain and Gemini requests
      src/capture.rs       the global quick capture shortcut
      src/calendars.rs     downloads outside calendars' iCal links
      src/files.rs         file chooser, stored copies, opening files
  mobile/                  @atlas/mobile: Expo SDK 58, Expo Router, NativeWind (an empty shell)
packages/
  core/                    @atlas/core: shared logic, models, data layer, hooks, assistant
    src/local/             the SQLite data layer and its migrations
    test-support/          the shared data contract tests
  db/                      @atlas/db: Drizzle schema for the parked server
supabase/                  parked server config and migrations
docs/
  roadmap.md               the plan, and where each section stands
  decisions/               architecture decision records
```

### Architecture

- **Shared logic, platform UI.** Models, validation, the data layer, hooks, search and the assistant live in `@atlas/core` and are written once. Each app has its own interface; mobile never reuses desktop components.
- **One data interface.** Screens read and write only through `AtlasData` (`packages/core/src/data.ts`). On desktop it is `createLocalAtlasData`, over SQLite through the Tauri SQL plugin; in tests, an in-memory fake. Every data layer passes the same contract tests.
- **Data on the device** (decision 0002). One implicit workspace, no account. A Supabase backend with row-level security exists but is parked until sync is designed.
- **Documents** are a versioned, restricted ProseMirror JSON format (decision 0001), validated on the way in and out; never stored as HTML. Imported files are kept beside the database and reached through a `FileAccess` interface; the web view never handles paths on the Mac (decision 0006).
- **The calendar is computed**, not stored: `scheduleDays()` builds each date from timetables, events, exams and tasks. Deadlines are computed too.
- **The assistant** (decisions 0004 and 0005): `assistant-engine.ts` is the tool loop and does not know which provider answers (`ChatModel`); `openai.ts` speaks OpenAI's chat format, which Gemini also accepts; tools live in `assistant-tools*.ts`, each with a Zod input schema, a run over `AtlasData`, and for changes a plain-words summary and an undo.
- **Design** (decisions 0003, 0007 and 0012): a 60/30/10 palette of Polar White, Glacier Blue and Racing Red in `index.css`, with roles built on it; components use only roles. Light ("Polar") and dark ("Midnight", decision 0012) are a `data-theme` attribute on `<html>`, chosen before the first paint. The assistant's sphere is particles on a canvas.

### Tests

- **Core** (`packages/core`): Vitest. Unit tests sit next to the code; the data layer runs the shared contract (`test-support/data-contract.ts`) against SQLite in memory. The assistant is tested with a scripted fake model; nothing calls Gemini. Every change tool is checked to undo exactly.
- **Desktop** (`apps/desktop`): Vitest and Testing Library over the whole app with in-memory fakes. The simulated browser cannot type into the editor, so editor tests use the editor's commands.
- **Mobile**: Jest with `jest-expo`.

### Conventions

- Work one feature at a time, desktop first; keep logic in `@atlas/core`.
- Every change to what the data layer does goes in `createLocalAtlasData`, the `AtlasData` interface, the contract tests and the desktop fake. Never edit a shipped migration; add one.
- No fake buttons and no canned AI answers: everything that ships works and is tested.
- Biome formats and lints; run `pnpm format` before committing.
- One small commit per feature or change, pushed to `main` once checks pass.
- `CLAUDE.md` holds the detailed rules for working on the code.

---

## Decisions and roadmap

| Record                                                                                | Decides                                                                      |
| ------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| [0001](docs/decisions/0001-document-format.md)                                        | The document format                                                          |
| [0002](docs/decisions/0002-data-on-the-device.md)                                     | Data lives on the device, with no account                                    |
| [0003](docs/decisions/0003-theme-and-device-preferences.md)                           | Theme tokens in two layers, and device preferences                           |
| [0004](docs/decisions/0004-assistant-with-the-users-own-key.md)                       | The assistant on your own key, kept in the keychain                          |
| [0005](docs/decisions/0005-daily-plan-and-an-assistant-that-can-change-everything.md) | A daily plan built from the calendar, and an assistant that changes anything |
| [0006](docs/decisions/0006-imported-files-links-and-auto-delete.md)                   | Imported files, links, auto-delete and the trash                             |
| [0007](docs/decisions/0007-polar-design-and-atlas-ai-mode.md)                         | The Polar design, the particle sphere, Atlas mode and the new Home           |
| [0008](docs/decisions/0008-reminders-while-the-app-is-open.md)                        | Reminders, sent by the app while it is open                                  |
| [0009](docs/decisions/0009-gemini-instead-of-openai.md)                               | The assistant on Google Gemini's free tier instead of OpenAI                 |
| [0010](docs/decisions/0010-quick-capture-read-on-the-device.md)                       | Quick capture read on the device, with a global shortcut                     |
| [0011](docs/decisions/0011-outside-calendars-by-ical-link.md)                         | Outside calendars read from their iCal links                                 |
| [0012](docs/decisions/0012-midnight-dark-palette.md)                                  | The dark theme's own palette, Midnight                                       |
| [0013](docs/decisions/0013-motion-system-and-the-atlas-sequence.md)                   | One motion system, and Atlas as a single movement                            |

The [roadmap](docs/roadmap.md) lists what each section has and lacks, and the order of work. Every step of the roadmap is built; what remains is listed there (sync and mobile, voice, menu-bar mode).
