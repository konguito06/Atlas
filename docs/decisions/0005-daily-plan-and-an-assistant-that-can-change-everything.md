# 0005: A daily plan built from the calendar, and an assistant that can change everything

Status: accepted, 2026-12-05. The daily plan was built on 2026-12-06 as the Plan area of Schedule (the first, and where Schedule opens); time blocks are events with `taskId` or `examId`. "Plan my day" was built on 2026-12-06: the Plan area's button asks the assistant, whose `find_free_time` and `plan_time_blocks` tools (`packages/core/src/assistant-tools-planning.ts`) place a checked, non-overlapping plan as one approved change.

## Context

ATLAS is meant to become an AI-assisted planner for daily life, not only a place to store tasks and dates. Two things are missing for that. First, there is no view of a single day as a plan you work through. Second, the assistant can only add a few kinds of item and change a few fields on a task (decision 0004).

## Decision

### The daily plan

- **It is a third area of Schedule:** Today's plan, Calendar, Timetable. The four sections stay as they are. Home's view of today links to it.
- **The plan is the calendar, not a copy of it.** A day's plan is `scheduleDays()` for that date: timetable entries, events, exams and due tasks, laid out as a timeline to work through. By default it shows exactly what the calendar shows. No separate "plan" record is stored, so the plan and the calendar can never disagree.
- **Editing the plan edits the calendar.** Adding a study block, moving something or making it longer changes a real calendar item, and the change shows in the day, week and month views too.
- **A time block is an event with an optional link** to a task or an exam. This adds no new kind of item. As with `Task.examId`, the link is always optional, and deleting the task or exam keeps the block.
- **Weekly timetable entries are fixed in the plan.** They are changed in the timetable editor or by the assistant, as now. Skipping one class on one day needs exceptions to the timetable, which is a separate, later decision.
- **"Plan my day" is an assistant ability, not a separate engine.** It reads the day, the open tasks and the coming exams, and proposes time blocks for the free gaps. The whole proposal is one change that the person sees in full and accepts or declines. Nothing is placed without that approval.

### The assistant can change everything

- **Every kind of item gets tools to add, change and delete it:** tasks, subtasks, projects, exams, events and time blocks, timetables and their entries, documents (title, folder, favourite, and contents), and folders.
- **The approval rule from 0004 is unchanged and applies to all of them.** Each change is described in plain words and runs only if the person allows that exact change. A delete says plainly what will be lost.
- **Edits to a document's contents go through the document format.** The assistant writes blocks that `fromEditorJson`/`parseDocument` accept, never raw HTML or JSON outside the format (decision 0001).
- **Everything still goes through `AtlasData`.** A new ability is a new tool, as described in CLAUDE.md under Assistant.

## Consequences

- Events gain optional `taskId` and `examId` fields. That needs a new migration, and changes to `AtlasData`, the shared contract tests and the desktop fake.
- The calendar must let you move and resize events (roadmap step 5) before the plan feels editable, so dragging comes early.
- With delete tools, a mistaken approval could lose data. Every change the assistant makes is therefore listed in the conversation with an Undo, which puts the workspace back exactly as it was (added 2026-12-05). Undo lasts as long as the conversation; it is not kept across New conversation or a restart.
- More tools make the tool list the model sees longer. If answers get worse, the tools can be grouped by section and offered only when relevant.
