# Design overhaul: research, audit and strategy

Roadmap step 12, written 2026-12-07. The palettes (Polar, decision 0007; Midnight, decision 0012) and the 60/30/10 rule do not change; everything here is about how they are used.

## Skills used

- **apple-design** (installed): springs that start from the current value and can be interrupted, symmetric enter/exit paths anchored to their source, materials for hierarchy, size-specific tracking, reduced-motion equivalents. The main reference for the motion system and the sphere.
- **animate**, **animation-performance**, **review-animations**, **emil-design-eng**, **charles-ux-animation** (installed): the decision order for each animation, keeping the canvas off the main thread's way, and the polish checklist.
- **web-design-guidelines** (installed): the accessibility and interface audit.
- **playwright** (MCP): looking at references and at every screen of ATLAS in both themes.
  No new skills were installed: the ones above cover design, motion and performance; others found are repetitions of them.

## References

Looked at directly (2026-12-07): Linear, Raycast, Godly, Awwwards (behind a cookie wall). From the products themselves: macOS apps, Things 3, Notion, Notion Calendar, Arc, Craft, Superhuman.

| Reference             | What makes it exceptional                                                                   | Technique                                                                                           | For ATLAS                                                                            |
| --------------------- | ------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| Linear                | Hierarchy from type, not boxes; one surface and hairlines; metadata quiet and right-aligned | Lists without containers; 13 px UI text, low-contrast labels; instant hover, no transition on press | Section pages lose their boxes: headings, hairlines, right-aligned metadata          |
| Raycast               | A single brand colour carrying the whole identity; grain-like particles                     | Particles built from many tiny dots with depth falloff; light emitted, not drawn                    | The sphere: more, finer particles, light that comes from density, red only as sparks |
| Things 3              | Calm; completion is a small celebration                                                     | The tick box fills with a spring, the row settles away a beat later                                 | Tick boxes pop; done rows fade instead of jumping                                    |
| Notion Calendar       | Time is easy to read at a glance                                                            | Thin hour lines, the now line as the one strong mark, events with a solid left edge                 | Calendar blocks with a coloured edge; quieter grid lines                             |
| Arc                   | Space-making transitions                                                                    | The new view grows from what was clicked                                                            | Atlas grows from the sphere and returns into it                                      |
| macOS (Sonoma–Tahoe)  | Materials and depth                                                                         | Sheets materialise (scale + blur), menus anchor to their trigger, spring defaults with no overshoot | Dialogs materialise; one set of springs for all UI                                   |
| Superhuman / Craft    | Speed and writing comfort                                                                   | Keyboard first; a writing column with generous measure                                              | The editor's column, toolbar that recedes while typing                               |
| Godly (curated sites) | Restraint: one strong idea per page                                                         | Large type, generous space, motion only where it explains                                           | One focal point per screen: Home's is today, Atlas's is the sphere                   |

## Audit of ATLAS (both themes)

- **Home**: nine cards of equal weight in three columns; nothing says what matters first. Today's schedule sits in the third column. The header crowds the sphere with three buttons.
- **Everywhere**: motion is written ad hoc (durations 150–900 ms, one easing); no shared tokens. Dialogs zoom from 95 % like any web modal. Tick boxes change instantly. Lists appear all at once.
- **Section pages**: the area tab and the page title repeat each other ("Habits" twice). Rows are well spaced but metadata competes with titles.
- **Schedule**: event blocks are flat washes with a border; the now line is good; hour lines compete with events.
- **Sidebar**: the selected item has both a filled background and a red bar; fine, but the selection jumps instead of moving.
- **Atlas**: the sphere grows from its corner and opens into orbits, but has no hover or cursor response, opening has no activation beat, closing does not draw the particles back, and thinking looks like idle sped up.

## Strategy

1. **Foundation**: motion tokens (`--motion-*` durations, easings and a spring curve), a type scale with size-specific tracking, materialising dialogs and popovers, tick boxes that pop, staggered list entrances, reduced motion everywhere.
2. **Home**: one focal band for today (agenda with the now line, tasks, habits), then a quieter row for the week, what is coming and the work in progress; fewer boxes, the sphere given room.
3. **Atlas**: keep Canvas 2D (already smooth, no dependency; WebGL is not needed at this particle count). Add a state machine (idle, hover, activating, listening, thinking, responding, closing) to the particle simulation, cursor proximity, an activation that accelerates and flares the sphere before it travels and opens, orbital rings while thinking, and a closing that pulls the orbits back in and rebuilds the sphere on its way home.
4. **Sections**: Documents, Tasks & Exams, Schedule, sidebar and Settings to the same standard.
5. **Motion**: section changes, the sliding selection in the sidebar and segmented controls, completion, dragging.
6. **Quality**: both themes, three window widths, reduced motion, the full test suite.
