# FrankenStack design system: Galvanic

Mode: **Operate**. FrankenStack is a working tool: people come to fix a blueprint and ship it. Scanability, consistency and familiar controls come first. The world lends only type, palette, density and one signature move.

## World

Galvanic is the electrical lab where Frankenstein's creature was brought to life, read as a modern workbench rather than a costume: warm ink-black benches, parchment paper, copper wiring. No neon green, no glows, no fake terminal chrome.

## Palette

Tokens live in `tailwind.config.ts`. The `zinc` and `lime` ramps are remapped to `ash` and `copper`, so every neutral and accent class resolves here.

| Role | Token | Value |
| --- | --- | --- |
| Ground | `ash-950` | `#110f0d` |
| Panels, sidebar | `ash-900` | `#181512` |
| Raised, hover | `ash-800` | `#2a251f` |
| Borders | `ash-800` / `ash-700` | `#2a251f` / `#3a332c` |
| Body text | `ash-100` | `#eee7dc` |
| Secondary text | `ash-400` | `#b3a797` |
| Accent (actions, selection, focus) | `copper-400` | `#e8925a` |

State colours sit on top of the palette only where they carry meaning: emerald for pass, amber for warning, rose for critical, sky for info. Copper is never used for state.

## Type

- **Instrument Sans** (self-hosted via `@fontsource-variable`) for everything: headings, labels, body, numbers.
- **JetBrains Mono** only for code, file paths, hashes, SQL and hex values. Never as decoration.
- Fixed product scale: 11 / 12 / 14 / 15 / 24 / 30 / 48 px. All numbers are tabular.
- Headings are plain sentences. No eyebrow labels above headings, no section numbers, no all-caps tracking.

## Signature move: the suture

A dashed copper stitch marks a seam between organs:

- under the active organ in the sidebar;
- as the 20-segment score meter (each segment is 5 points, so it reads exactly);
- as a brief copper flash plus a `+N` delta on any sidebar score that moved because another organ acted.

It appears for a moment and then rests. It is never ornament.

## Components

One family of each: `Button` (primary, secondary, ghost, danger), `Panel`, `Badge`, `Toggle`, `Segmented`, `CodeBlock`, `Score`, `Modal`, `EmptyState` in `src/components/ui.tsx`. Radius scale 4 / 6 / 8 px. Shadows have an offset and a blur. Buttons press 1 px on click and grow to 44 px tall on touch screens.

Modals only where focus must be protected (BYOK key, reset confirmation).

## The one authored moment

When the blueprint first crosses into GO, a single pulse of current runs along the header seam and a
banner says "It's alive." It plays once per crossing, rests after about three seconds, and is skipped
under `prefers-reduced-motion`. Nothing else on the page performs.

## Motion

150 to 250 ms, ease-out, for state changes only. One authored moment: the suture flash when a change ripples across organs. Data-flow dashes in the architecture diagram show request direction. Everything rests under `prefers-reduced-motion`.

## Browser surfaces

Selection, caret, focus rings, scrollbars, range and checkbox accents and link underlines are themed from the palette in `src/app/globals.css`. A skip link is the first focusable element.
