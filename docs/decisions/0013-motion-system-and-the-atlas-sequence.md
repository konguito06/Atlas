# 0013: One motion system, and Atlas as a single movement

Status: accepted, 2026-12-07 (roadmap step 12). Builds on decisions 0007 (design) and 0012 (Midnight); the palettes do not change.

## Context

Motion was written ad hoc (150 to 900 ms, one easing), dialogs zoomed like any web modal, and Atlas opened by growing and closed by shrinking, without a beginning or an end. The owner asked for an Apple × Linear × Notion feel with a JARVIS-like assistant, and for opening and closing to be "two directions of the same coherent animation system". Research and audit: `docs/design/research.md`.

## Decision

**Tokens** (`apps/desktop/src/index.css`):

- Durations: `--motion-instant` 100 ms (press feedback), `--motion-fast` 160 ms (exits, colour), `--motion-base` 240 ms (most changes), `--motion-slow` 420 ms (things that travel), `--motion-slower` 700 ms (the workspace receding).
- Easings: `ease-spring` (critically damped, sampled from the spring equation, no overshoot; the default for anything that moves), `ease-pop` (4 % overshoot, only for small things switched on, such as a tick), `ease-exit` (leaves quickly), `ease-atlas` (a plain ease-out for fades).
- Patterns: `atlas-enter` (a page settling in), `atlas-stagger` (parts of a page arriving 40 ms apart), dialogs that materialise (scale, blur, opacity) and leave faster than they came, segmented controls and the sidebar whose selection slides, tick boxes whose mark grows in, a line drawn through what is done.
- Reduced motion keeps fades and drops movement and scale everywhere; the sphere is drawn still, and redrawn when what it shows changes.

**Atlas** (`features/assistant/particle-sphere.tsx`, `assistant-panel.tsx`): Canvas 2D in one `requestAnimationFrame` loop outside React, no dependency (WebGL is not needed at about 1,100 particles). States: idle; hover and cursor response on Home (it turns towards the cursor, particles make way, it quickens); activating (a `pulse` spins it up and flares it); listening, thinking and responding, each distinct; opening and closing. The sequence:

1. Activation where the sphere is (170 ms).
2. Travel to the centre and growth (900 ms, spring curve), particles growing with it, while the space opens as a circle out of the sphere and the workspace recedes (`#root[data-atlas]`).
3. Halfway, fragments arc out onto three orbital rings, whose paths show faintly.
4. Closing: the orbits collapse inwards, accelerating (300 ms), then the sphere travels home as the circle closes into it (620 ms), and the sphere on Home settles with a ripple.

**Home** keeps cards for one thing only, the day's surface (schedule, today's tasks, habits); everything else on Home sits under a small heading with a hairline.

## Consequences

- New motion uses the tokens, not literal durations or curves.
- Changing how Atlas opens means changing the constants at the top of `assistant-panel.tsx` together, so the two directions stay mirrored.
- The sphere costs one canvas loop on Home while it is visible; the browser pauses it when the window is hidden.
