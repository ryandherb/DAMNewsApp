# Design

The look is **Engineering Pad**: the lecture as a lab notebook. Visuals are drafted onto white graph paper with a gray grid, and the transcript is written on a ruled notebook page with a red margin. The tokens live in `src/App.css`. Product context lives in [PRODUCT.md](PRODUCT.md).

## Principles

- **The paper is decoration and stays faint.** The quadrille grid (`--grid`, `--grid-major`) and the notebook rules (`--ruled`) never carry meaning and never compete with text.
  - Text that sits on graph paper gets a solid patch: figure captions, the position counter, section headings, and the empty state.
- **AAA text contrast everywhere.** Every text token meets 7:1 on the surface it sits on. Structural lines meet at least 3:1.
- **Ink blue (amber in dark) means "press me".** It's used only on the primary action and links.
- **Never rely on one cue.** State is shown by shape, text, or position as well as tone:
  - Live status is a solid red dot; stopped is a hollow ring.
  - Disabled buttons get a dashed edge.
  - Toggles and the current item invert, and the current item also gets a drawn marker.
  - Interim words get a dashed underline.
  - Terms are bold with a heavy underline; formulas are boxed monospace.
- **Light by default, dark on request.** Everyone starts on the white graph-paper look, whatever their device's dark-mode setting. The **Dark mode** toggle (`aria-pressed`) switches to a charcoal pad, sets `<html data-theme="dark">`, and is remembered.
- **The student controls presentation.** Text size (100–400%), highlighting, and dark mode persist.

## Color tokens

Light values are below. Dark mode overrides the same tokens under `:root[data-theme="dark"]` in `src/App.css`: charcoal `#121212` paper, `#f2f2f2` ink, and amber `#ffc940` for actions and focus.

| Token | Light | Use |
|---|---|---|
| `--ground` | `#fafaf8` | graph paper, under the grid |
| `--grid` / `--grid-major` | `#dededa` / `#c6c6c0` | quadrille, heavier every 5th cell |
| `--paper` | `#ffffff` | notebook page, top bar, buttons, caption patches |
| `--ink` | `#111111` | text |
| `--ink-2` | `#333333` | secondary text, earlier transcript lines |
| `--rule` | `#111111` | 2–3px structure lines |
| `--ruled` | `#cfcfca` | notebook lines |
| `--margin` | `#c8102e` | notebook margin rule, live dot, current-line dot |
| `--action` | `#0a2a8c` | primary action and links only |
| `--selected-bg` | `#111111` | pressed toggles, current history item |
| `--highlight` | `#fff06a` | text selection |
| `--focus` | `#0a2a8c` | 4px focus ring, 3px offset |

## Type

- **Faces.** Atkinson Hyperlegible Next for everything (drawn by the Braille Institute for low-vision readers). Atkinson Hyperlegible Mono for figure numbers, counters, the text-size value, formulas, and demo credentials. Both load from Google Fonts in `index.html`, with a system-ui fallback.
- **Product UI.** Fixed rem sizes. Buttons are 1.0625rem/600, the primary is 800, and visual titles are 1.5–2rem/800.
- **Transcript.** Sized by the user (base 1rem × text size %). Line-height is `--line: 1.6em`, and the notebook rules are drawn at the same `--line`, so text stays on the rules at every size. Lines are capped at 48ch.

## Layout

- **Desktop.** A top bar, then the desk: the graph-paper stage (1.5fr) beside the notebook column (at least 20rem). A 3px ink line between them comes from the grid gap.
- **Under 56rem.** The stage stacks above the notebook, which takes 45% of viewport height.
- **Under 48rem.** Display options (highlight, text size, dark mode, clear) fold behind a **Display** button using `aria-expanded`. The visual toolbar goes icon-only, keeping its text as the accessible name.

## Components

- **Buttons.** At least a 3rem target, 2px rule, 0.375rem radius. Icon plus text, using the stroke icons in `src/components/Icon.tsx` (24px grid, 2.25 stroke).
- **Figure.** A 3px ink frame drawn on the graph paper. The caption comes first, on a paper patch: a `Fig. N` mono tag, then the kind and title, then the text description. Equations sit on a paper patch; other drawings sit straight on the grid.
- **History and Pinned.** Shown below the figure, with each history item prefixed by its figure number.
- **Notebook.** A red margin rule at 2.4rem (2rem on phones). The current line is full ink, weight 600, with a red dot on the margin. Earlier lines use `--ink-2`.
- **Sign-in.** A notebook card laid on the pad. Its masthead is ruled, with the margin rule and underlined key words.

## Motion

Only two things move, and neither runs under `prefers-reduced-motion`:

- A new figure rises 0.5rem as it arrives (220ms, expo-out).
- The live dot pulses.

Button state changes take 150ms.
