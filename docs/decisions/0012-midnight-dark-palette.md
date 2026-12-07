# 0012: The dark theme gets its own palette, Midnight

Status: accepted, 2026-12-07. Replaces the dark theme ("Navy") of decision 0007; the light theme and the rules for roles stand.

## Context

The dark theme was the light palette turned dark: a navy ground with glacier blue turned to light. The owner asked for a better dark palette, which could be entirely different from the light one, found on Pinterest. Searches for dark-mode UI palettes (2026-12-07) turned up one family again and again: six steps of deep teal-ink, from "Midnight Teal" to "Cloud White".

## Decision

The dark theme is **Midnight**, built from six palette steps in `apps/desktop/src/index.css`:

| Step          | Hex       | Role                                                              |
| ------------- | --------- | ----------------------------------------------------------------- |
| Midnight Teal | `#06141B` | background; a shade darker for the sidebar                        |
| Deep Ocean    | `#11212D` | surfaces, popovers; cards sit between the two                     |
| Slate Blue    | `#253745` | what is selected (`accent`)                                       |
| Blue Mist     | `#4A5C6A` | in reserve for quiet details                                      |
| Ash Blue      | `#9BA8AB` | secondary text (`muted-foreground`) and the lines, at low opacity |
| Cloud White   | `#CCD0CF` | what can be pressed (`primary`), with Midnight Teal text          |

Text is a slightly brighter cloud (`#E2E7E6`), links a soft teal (`#8FC1D4`), and red (`#FF5A65`) keeps its job: emphasis only. The sphere's particles are cloud with a teal glow and red accents.

## Consequences

- Components change nothing: they use roles only, as decisions 0003 and 0007 require.
- Pressable things are pale on dark, as in Linear or Apple's dark controls, instead of light blue.
- The light theme ("Polar") is unchanged, so the two themes no longer share their hues; red is the common thread.
