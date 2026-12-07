# 0007: The Polar design, a particle sphere, and Atlas mode

Status: accepted, 2026-12-05. Replaces the palette and the "no cards" rule of decision 0003; the two-layer token system, the `data-theme` attribute and device preferences in 0003 stand.

## Context

The first look (sand, navy, teal, gold, no cards) read as quiet but plain, and the assistant's sphere was a gradient ball with no sense of intelligence. The owner set a new direction: calm and minimal like macOS, organised like Notion and Linear, with a subtle "Jarvis" feeling around the assistant, and a 60/30/10 palette of Polar White, Glacier Blue and Racing Red.

## Decision

### Palette and roles

- **Polar White (#F8FAFC) is the ground (about 60%), Glacier Blue (#D9E7F7, with #EEF3FB and the deep #23466E) the identity (30%), Racing Red (#D7263D) the emphasis (10%).** Text is ink (#0F172A) and slate (#64748B); lines are #E2E8F0.
- **Red is for emphasis only:** "now", today in the calendar and week, alerts such as overdue counts and an exam within three days, the selected section's marker, favourites, and small details of the assistant. Never a large background.
- **Light theme ("Polar")** is white cards on the polar ground with a glacier sidebar. **Dark theme ("Navy", replaced by "Midnight" in decision 0012)** is a deep navy ground (#0E1626) with navy cards, glacier blue turned to light, and a brighter red (#FF4D5E).
- The roles keep their names (`background`, `card`, `primary`, `accent`, `signal`, `link`, …); `surface` (a soft glacier fill) and `shadow-card` are added. Components still use roles only.

### Shape

- **Cards are allowed where a page is a dashboard** (Home): consistent white or navy sheets with a hairline border, a soft shadow and a 0.75rem radius, each with an icon, a title and a quiet "All →" link. Pages that are lists or editors (Documents, Tasks, Schedule) keep headings, hairlines and space.
- Serif (`font-heading`) for titles, dates and figures that matter; the system sans for everything else.

### The sphere

- **The assistant's sphere is a few hundred to a couple of thousand particles on a turning sphere, drawn on a canvas** (`features/assistant/particle-sphere.tsx`), with no 3D library. Nearer particles are brighter and larger; a few carry the red light.
- **It moves differently for each state:** idle turns slowly and breathes; listening sends rings down its surface; thinking turns faster and shimmers; responding pulses.
- **It can come apart:** given `open`, some particles leave the surface and orbit the core as small slivers, and the core shrinks to make room.
- **It can grow:** given `grow`, it is drawn smaller or larger without changing the size of its particles, so a small sphere opens up into a large one. The large sphere has fewer, bigger particles (about 1,100 at 2 px) than the small one (620, finer).
- With reduced motion it is drawn once and holds still. Its colours come from the theme (`--sphere-particle`, `--sphere-glow`, `--sphere-accent`).

### Atlas mode

- **Clicking the sphere on Home, Ask Atlas in the sidebar, or ⌘J opens Atlas over the whole window.** The sphere grows from where it was clicked to the centre and comes apart into orbits; closing reverses it.
- Empty, it shows the large sphere, "Atlas", a central input with the voice button, and suggestions (Plan my week, What should I study today?, Summarize my documents, Show upcoming deadlines, Create a task). Talking, the sphere moves to the top, the conversation fills the middle and the input stays at the bottom.
- The conversation is kept by the workspace, so it lasts while Atlas is closed. Everything the assistant did before (approvals, the list of changes with Undo, New conversation) is unchanged.

### Home

- **Three columns of cards.** Left, what to do: Today (quick add and the tasks due today or overdue), Upcoming (due this week), Documents. Centre, how the week is going: This week, At a glance (a ring of this week's tasks done, with tasks done, overdue, class time and events), Projects. Right, what is coming: Exams (with countdowns), Schedule (today's classes and events in one line of time, with what is on now), Events.
- The header holds the greeting, the date and clock in serif, New task and New document, and the sphere.

## Consequences

- The gold "now" colour is gone; `signal` is red.
- Home's tests describe the new layout; the dashboard can later be made customisable by choosing which cards show.
- A design preview (`apps/desktop/preview.html`, served by `pnpm dev` at `/preview.html`) runs the real interface over sample data in a browser, for looking at the design without the Tauri window. It is never part of the built app.
