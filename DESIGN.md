# Design

The look is **Lecture Hall**: the screen is a lecture hall, and three objects share one desk.

| Object | Screen region | Feeling |
|---|---|---|
| Chalkboard in a wooden frame | Visuals stage (left, largest) | What the professor draws. Dark green slate, chalk-white strokes, yellow chalk for labels. |
| Index cards | History and Pinned (middle column) | Small cream cards for moving between figures. |
| Lined paper handout | Transcript (right) | What the student reads. Warm paper, faint blue rules, serif text. |

Around them is a desk the pale green of an old classroom wall, with faint grain. (The spec had a cream desk; cream/beige pages are a common AI-builder default, so the desk echoes the board instead and the warm paper stays on the cards.) Dark mode is the same hall with the lights dimmed.

Where things live:
- Tokens: `src/index.css`.
- Primitives: `src/components/ui/` (Button, Card, Separator).
- Product context: [PRODUCT.md](PRODUCT.md).

## Principles

- **Physical metaphor, digital restraint.** Grain, chalk roughness and ruled lines stay faint. They give a sense of place and never carry meaning or compete with text.
- **One loud color per mode.**
  - Green (light) or chalk yellow (dark) marks the primary action only.
  - Brick red appears only for "live".
- **Never rely on color alone.**
  - Live is a filled red dot, a pulse, and the word "Listening". Stopped is a hollow ring and "Stopped". An error shows a warning icon.
  - Toggles use `aria-pressed` plus a filled background.
  - The current history item also gets a chevron.
  - Formulas are monospace as well as amber.
- **Readable first.**
  - Every body-text pairing meets 7:1 (AAA). Form-field edges meet 3:1.
  - Transcript text is sized by the user (100–400%), and the ruled lines scale with it because they are sized in em.
- **Honest drawings.** The board only draws a figure from real data (`sketch` on the visual). A visual without one shows its caption alone, so a drawing can never contradict its description.
- **Light by default, dark on request.** Everyone starts in light, whatever the OS setting. The **Dark mode** toggle sets `<html data-theme="dark">` and is remembered.

## Color tokens (OKLCH)

| Token | Light | Dark | Use |
|---|---|---|---|
| `--background` | `0.93 0.014 170` | `0.18 0.015 165` | Desk / page |
| `--foreground` | `0.24 0.02 60` | `0.93 0.015 90` | Body text |
| `--card` | `0.988 0.006 95` | `0.22 0.018 165` | Cards, transcript paper, top bar |
| `--primary` | `0.36 0.07 160` | `0.86 0.1 95` | Primary button, logo badge |
| `--primary-foreground` | `0.97 0.015 90` | `0.2 0.02 165` | Text on primary |
| `--secondary` | `0.91 0.016 170` | `0.27 0.02 165` | Secondary buttons |
| `--muted` | `0.92 0.014 170` | `0.27 0.02 165` | Quiet fills |
| `--muted-foreground` | `0.40 0.03 60` | `0.79 0.02 100` | Secondary text, earlier transcript lines |
| `--accent` | `0.91 0.022 170` | `0.29 0.025 165` | Hover, pressed toggles, current history item |
| `--destructive` | `0.47 0.16 32` | same | Stop listening, error edges and icons |
| `--border` | `0.85 0.016 170` | white 11% | Card and divider lines |
| `--input` | `0.6 0.02 170` | `0.55 0.02 120` | Form field edges |
| `--ring` | `0.5 0.09 160` | `0.8 0.1 95` | Focus ring |
| `--live` | `0.55 0.18 32` | `0.7 0.16 32` | Live dot and pill tint |
| `--live-foreground` | `0.42 0.16 32` | `0.8 0.12 32` | The word "Listening" |
| `--term` | `0.88 0.06 160` | `0.38 0.07 160` | Key-term highlight (mint) |
| `--formula` | `0.9 0.09 85` | `0.40 0.08 85` | Formula highlight (amber), text selection |

The chalkboard tokens are `--slate`, `--slate-2`, `--chalk`, `--chalk-dim`, `--chalk-yellow`, `--wood` and `--ledge`; their values are in `src/index.css`. On the board, the focus ring is chalk yellow, because green is invisible on slate.

### Differences from the original spec, and why

The spec says its own text pairings must hold 7:1, and a few of its values didn't. Each change below is the smallest one that passes:

- **`--muted-foreground`:** light 0.47 → 0.40 (it was 6.6:1 on cards); dark 0.74 → 0.79 (it was 6.1:1 on the accent fill).
- **Dark `--formula`:** 0.42 → 0.40 (transcript text on it was 6.9:1).
- **`--destructive`:** 0.52 → 0.47, so white "Stop listening" text holds 7:1 (it was 6.0:1).
- **Dark `--wood`:** 0.38 → 0.46, so the frame still outlines the board on the dark desk.
- **Highlighted words:** always `--foreground`, even inside a dimmed earlier line. Muted text on the mint and amber tints fell to about 5:1 in dark mode.
- **New tokens:**
  - `--live-foreground`, so the "Listening" word reads at 7:1 (plain `--live` was 5.1:1).
  - `--input`, for form-field edges.
- **Focus ring:** a solid 3px outline with a 2px offset, not the ring at 50% alpha. At 50% it fell below 3:1, and in dark mode it vanished on the yellow primary button.
- **Alerts:** text uses `--foreground`, with the destructive color on the border, tint and icon. Dark destructive text was 2.9:1.
- **Layout:** the display options fold behind **Display** below `xl` (1280px), not `md`. Between 768 and 1280px they pushed the title and status pill off the bar.

## Type

| Role | Face (token) | Where |
|---|---|---|
| UI | Atkinson Hyperlegible Next (`--font-sans`) | Buttons, history items, descriptions, status. 0.875rem/500; status 0.75rem. |
| Editorial | Newsreader (`--font-serif`) | App title 1.5625rem/620, card titles 1.25rem/620, sign-in heading 2.25rem/600, transcript body (1rem × text size, weight 450). |
| Chalk handwriting | Caveat (`--font-hand`) | Figure titles 2.4rem/700 (1.9rem on phones); empty-board heading 2.25rem/700. |
| Data | Atkinson Hyperlegible Mono (`--font-mono`) | `Fig. N` chips, the `2 of 5` counter, the size readout, formulas (0.92em). |

All four are variable fonts loaded from Google Fonts in `index.html`, so weights in between (450, 620) are available.

- **Headings:** tracked tight (−0.015em to −0.025em). Each heading level is at least 1.25× the one below: 16px body, 20px card titles, 25px app title.
- **Figure number:** the `Fig. N` chip sits on the title's own line, like a caption, not as a label stacked above it.
- **Transcript:** line-height is 1.75em. The rules are one 1px line per 1.75em background tile, and sit just under each baseline. Lines are capped at 60ch.

**Why not the spec's Inter, Fraunces and JetBrains Mono:**
- Inter and Fraunces are the default faces of AI site builders, and the team chose to avoid that look.
- Newsreader keeps the warm, literary serif the handout needs.
- Atkinson Hyperlegible was drawn by the Braille Institute for low-vision readers, who are half of this app's users.

## Layout

- **Page:** the root is `flex h-svh flex-col`. The top bar is 4rem tall, `--card` at 70% with a backdrop blur.
- **≥ lg (1024px):** the main grid is `1.5fr | minmax(22rem, 1fr)`.
  - The visuals cell is itself `1fr | 16rem` at `xl`: the board, then the cards column.
- **< lg:** visuals stack above the transcript, which takes 45svh. The cards scroll under the board, and picking a figure from them scrolls the board back into view.
- **< xl:** display options fold behind a **Display** button (`aria-expanded`, `aria-controls="display-options"`). It opens a full-width panel over the content; Escape closes it.
- **< sm:**
  - Board toolbar buttons go icon-only and keep their labels as screen-reader text.
  - The app title becomes screen-reader-only.

## Components

- **Button:** shadcn-style, built with `cva`.
  - Variants: default, destructive, outline, secondary, ghost, link.
  - Sizes: default h-9, sm h-8, lg h-10, icon.
  - On the board, buttons are transparent dim chalk; pressed is yellow chalk on white/10%.
- **Status pill:** `role="status"`. Stopped is a hollow ring; Listening is a brick dot with a ping halo (motion-safe only); an error shows a warning icon.
- **Chalkboard:** a 0.6rem wood frame, slate with grain and an eraser smudge, an inset vignette, and a chalk ledge.
  - Drawings and equations use the `#chalk-rough` displacement filter.
- **Figure:** caption first.
  - A dashed `Fig. N` chip, then the Caveat title with its kind in yellow chalk, then the description.
  - Then either a line-art sketch (function graph with axes and labelled points, timeline, or steps) or a KaTeX equation that scales with the board (1.9–3.5rem).
  - The figure is centered vertically on the board. Below `lg` the board grows to fit its figure, so there is one scroll area instead of nested ones.
  - The empty board shows a hand-drawn stick of chalk rather than a stock icon.
- **History and Pinned:** index cards, with a heavier blue rule under the heading (`--card-rule`), like a real index card. Red stays reserved for "live".
  - The current item is `aria-current`, accent-filled and semibold, with a chevron.
  - Pinned is empty until something is pinned.
- **Transcript:** a paper card with a warm shadow and `.paper-lines`, set in Newsreader.
  - Earlier lines are `--muted-foreground`. The newest line is `--foreground` at weight 560, so it stands out at a glance. Interim text is italic and `aria-hidden`.
  - The transcript stays pinned to the newest line, including through resizes and rotation. If the student scrolls up, a **Jump to newest** button appears.
  - **Clear** can be undone for 10 seconds, from a bar at the foot of the transcript.
  - Highlights are `.hl-term` (mint, 600) and `.hl-formula` (amber, mono).
- **Alerts:** full-width under the top bar, with a warning icon and a **Try again** button that restarts listening. Meanwhile the transcript's empty state says listening is off.
- **Sign-in:** a paper card topped with a strip of chalkboard carrying the tagline in chalk.

## Motion

Everything is gated on `prefers-reduced-motion: no-preference`:
- A new figure rises 0.5rem as it arrives (220ms, expo-out). It replays on figure change.
- The live dot pings.
- Buttons and list items use `transition-colors`.
