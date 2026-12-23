# IFlow's look: petrol and marker

The look of the whole product since December 2026: the public website, the sign-in pages, every page of the app and
the staff console. It replaces the indigo and lilac colours of website v2. Layout and behaviour of the website are
still described in [website-v2/DESIGN.md](website-v2/DESIGN.md); for colours, fonts and drawings this file is right.

## The idea

A desk at work. The frame is deep petrol, the work lies on it as a white sheet, and someone has been over it with a
marker: a circle round the question, a line under where you are, a note stuck to the side.

The marker always means one of three things: **look here**, **you are here**, or **done**. If a stroke means none of
them, leave it out. One drawing per screen, and none next to a full table or form.

## Colours

| Name | Value | Used for |
|---|---|---|
| Petrol | `#0B3440` | The frame: sidebar and top bar, website header, heroes and footer |
| Action petrol | `#0B6A80` | Buttons, links, focus, "in review" (6.2:1 with white) |
| Marker | `#FFC53D` | Create, the main website button, strokes, notes. Never text on white |
| Coral | `#FF7A59` | A second colour inside drawings and tiles. Never an error |
| Ink | `#10262E` | Text |
| Desk | `#F2F5F6` | Page background behind panels, columns, empty states |

App colours are variables in `src/app/globals.css` (every theme has its own set), website colours are the `--site-*`
variables in `src/styles/site.css`. Do not write a hex value in a component.

**Work stages** look the same everywhere (`STAGE_COLOR` in `src/components/shared/StatusGlyphs.tsx`): to do is grey, in
progress amber, in review petrol, done green. Always with an icon or a word.

**Charts** use `--series-1` to `--series-8` in that order. The set is checked for colour blindness in light and dark; if you
change one, check the whole set again.

## Type

| Font | Variable | Used for |
|---|---|---|
| Parkinsans | `--font-display` | Page titles, dialog titles, big numbers (`.text-display`) |
| Figtree | `--font-sans` | Everything else |
| Shantell Sans | `--font-marker` | Short handwritten notes only (`.note`, `.site-note`), never instructions someone must read |
| JetBrains Mono | `--font-jetbrains-mono` | Code |

Sentence case everywhere, no all-caps labels.

## Drawings

`src/components/sketch`: `<Sketch name>` for pictures, `<Mark name>` for strokes, `<Marked>` to underline or circle
words. They are SVG paths drawn in code (`pen.ts` adds the wobble, `art.ts` holds the drawings), so they follow the
theme's colours and need no image files. All are hidden from screen readers. With "reduce motion" on they appear
finished instead of drawing themselves.

To add one, add it to `ART` or `MARKS` in `art.ts`. Its name is then checked by TypeScript everywhere.

## Building blocks

- `.chrome` is the petrol frame and `.sheet` puts the normal theme back inside it (menus that open from the frame).
- `.desk` is the dotted desk, `.sticky-note` a note on it, `.tiles` a row of softly coloured figures.
- `PageHeader` is the top of an app page: title, one line, a drawing, buttons.
- `EmptyState` takes `sketch`. Say what belongs there and offer the button that starts it.
- Tabs mark the open one with a marker line (`.sk-tab`).
- `SelectMenu` is the dropdown for values that have a mark of their own (status, type, priority, severity, person, board);
  `option-lists.tsx` has the ready-made lists with icons. The browser's own list can't show icons, so `Select` is only for
  plain words.
- Website: `PageHead` for the top of a page, `.site-desk` for the white sheet below it, `Slab` for a petrol section,
  `CtaSlab` for the yellow closing block.

The `.sk-*` rules sit outside Tailwind's layers on purpose: their names are put together in code, and Tailwind would
drop them.

## Themes and company colours

Light, dark, ocean, dracula, monokai and onedark all use the same frame, sheet and marker with their own values. The
website and sign-in pages are always light. A company's own colour (Admin, Workspace) is used for its mark and in
invites; it does not recolour the app.
