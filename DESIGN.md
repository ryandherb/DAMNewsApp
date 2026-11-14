# Design

The look is **Lecture Hall**: the screen is a lecture hall, and three objects share one desk.

| Object | Screen region | Feeling |
|---|---|---|
| Chalkboard in a wooden frame | Visuals stage (left, largest) | What the professor draws. Dark green slate, chalk-white strokes, yellow chalk for labels. |
| Index cards | History and Pinned (middle column) | Small cream cards for moving between figures. |
| Lined paper handout | Transcript (right) | What the student reads. Warm paper, faint blue rules, serif text. |

Around them is a desk the pale green of an old classroom wall, with faint grain. (The spec had a cream desk; cream/beige pages are a common AI-builder default, so the desk echoes the board instead and the warm paper stays on the cards.) 

Where things live:
- Tokens: `src/index.css`.
- Primitives: `src/components/ui/` (Button, Card, Separator).
- Product context: [PRODUCT.md](PRODUCT.md).

## Principles

- **Physical metaphor, digital restraint.** Grain, chalk roughness and ruled lines stay faint. They give a sense of place and never carry meaning or compete with text.
- **One loud color per mode.**
  - Green marks the primary action only.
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
- **Light only.** There is no dark mode, whatever the OS setting (removed at the team's request).

## Color tokens (OKLCH)

| Token | Value | Use |
|---|---|---|
| `--background` | `0.93 0.014 170` | Desk / page |
| `--foreground` | `0.24 0.02 60` | Body text |
| `--card` | `0.988 0.006 95` | Cards, transcript paper, top bar |
| `--primary` | `0.36 0.07 160` | Primary button, logo badge |
| `--primary-foreground` | `0.97 0.015 90` | Text on primary |
| `--secondary` | `0.91 0.016 170` | Secondary buttons |
| `--muted` | `0.92 0.014 170` | Quiet fills |
| `--muted-foreground` | `0.40 0.03 60` | Secondary text, earlier transcript lines |
| `--accent` | `0.91 0.022 170` | Hover, pressed toggles, current history item |
| `--destructive` | `0.47 0.16 32` | Stop listening, error edges and icons |
| `--border` | `0.85 0.016 170` | Card and divider lines |
| `--input` | `0.6 0.02 170` | Form field edges |
| `--ring` | `0.5 0.09 160` | Focus ring |
| `--live` | `0.55 0.18 32` | Live dot and pill tint |
| `--live-foreground` | `0.42 0.16 32` | The word "Listening" |
| `--term` | `0.88 0.06 160` | Key-term highlight (mint) |
| `--formula` | `0.9 0.09 85` | Formula highlight (amber), text selection |

The chalkboard tokens are `--slate`, `--slate-2`, `--chalk`, `--chalk-dim`, `--chalk-yellow`, `--wood` and `--ledge`; their values are in `src/index.css`. On the board, the focus ring is chalk yellow, because green is invisible on slate.

### Differences from the original spec, and why

The spec says its own text pairings must hold 7:1, and a few of its values didn't. Each change below is the smallest one that passes:

- **`--muted-foreground`:** 0.47 → 0.40 (it was 6.6:1 on cards).
- **`--destructive`:** 0.52 → 0.47, so white "Stop listening" text holds 7:1 (it was 6.0:1).
- **Highlighted words:** always `--foreground`, even inside a dimmed earlier line. Muted text on the mint tint was 6.6:1.
- **New tokens:**
  - `--live-foreground`, so the "Listening" word reads at 7:1 (plain `--live` was 5.1:1).
  - `--input`, for form-field edges.
- **Focus ring:** a solid 3px outline with a 2px offset, not the ring at 50% alpha. At 50% it fell below 3:1.
- **Alerts:** text uses `--foreground`, with the destructive color on the border, tint and icon.
- **Layout:** the display options fold behind **Display** below `xl` (1280px), not `md`. Between 768 and 1280px they pushed the title and status pill off the bar.

## Type

Every typeface and size is the student's choice, set in **Display** and remembered (`src/features/display`). The defaults are sans-serif.

| Region | Default | Choices | Size control |
|---|---|---|---|
| Transcript (`--font-transcript`, utility `font-reading`) | Atkinson Hyperlegible Next | Atkinson, Lexend, system sans, Newsreader (serif) | 100–400%, default 200% |
| Chalkboard (`--font-board`, utility `font-chalk`) | Lexend | Lexend, Atkinson, system sans, Newsreader | 75–250%, default 125% |
| Buttons and labels (`--font-ui`, utility `font-sans`) | Atkinson Hyperlegible Next | Atkinson, Lexend, system sans, Newsreader | 100–150% (scales every rem) |
| Data (`font-mono`) | Atkinson Hyperlegible Mono | fixed | follows its region |

- **Board content is sized in em.** That covers the title, figure chip, description, drawing and equation, so the chalkboard size scales all of it.
- **Board title:** 1.85em of the board font (`--board-title-size`), weight 600.
- **Headings:** the UI face at weight 700, tracked tight. Each level is at least 1.25× the one below: 16px body, 20px card titles, 25px app title.
- **Transcript:** line-height 1.75em, with the rules tiled at the same height so they sit just under each baseline. Lines are capped at 60ch, and the newest line is weight 560.
- **Font loading:** Google Fonts in `index.html` (Atkinson Next and Mono, Lexend, Newsreader; all variable).
- **No handwriting face.** The chalk handwriting font (Caveat) was dropped everywhere: it was hard to read at a glance. Anyone who had saved it moves to Lexend.
- **Sketch labels shrink to fit** their box or slot, and every label in a row shares one size.
- **Why not the spec's faces:** Inter and Fraunces are AI-builder defaults, and the team asked for sans-serif. Atkinson was drawn for low-vision readers; Lexend was designed for reading fluency.

## Pages and flow

Sign in (`/`), then the **dashboard** (`/dashboard`), then one class's lecture page (`/class/:classId`). This works like Canvas or Notability: you pick the class first, so the lecture page only holds the lecture. `/home` redirects to the dashboard, and an unknown class id goes back there too.

- **Dashboard:**
  - "Your classes" is a grid of class cards: 1, 2, 3 or 4 columns by width.
  - Each card is a small chalkboard with the class name in the board font, over a paper label. The label shows the subject, the term, how many figures and favorites the class has, and "Last opened" on the class opened most recently.
  - The whole card is a link that opens the class.
  - Delete is a bin in the card's corner and takes two presses. There is always at least one class.
  - **Add class** opens an inline form: name, subject, and an optional term.
  - The header has Sign out.
- **Lecture page:**
  - The top bar starts with **← Classes** (back to the dashboard), then the class name as the page heading with its subject and term, then the live status.
  - The class switcher popover is gone; the dashboard replaces it.

## Layout

- **Page:** the root is `flex h-svh flex-col`. The top bar is 4rem tall, `--card` at 70% with a backdrop blur.
- **≥ lg (1024px):** the main grid is `board share | handle | transcript`.
  - The student drags the handle between them, or focuses it and uses ←/→ (Home/End for the limits, Enter or double-click to reset), to give the chalkboard 35–75% of the width. Default 60%, remembered.
  - So it's obviously draggable, the handle is a green-outlined grip with a left-right arrow, on a rule running the full height. The cursor changes to the resize cursor, and "Drag to resize" appears on hover or focus.
  - The visuals cell is itself `1fr | 16rem` at `xl`: the board, then the cards column.
- **< lg:** visuals stack above the transcript, which takes 45svh. The cards scroll under the board, and picking a figure from them scrolls the board back into view.
- **Top bar:**
  - On the right: the **Highlight key phrases** toggle, **Display** (a popover with fonts and sizes), then Start/Stop.
  - On phones the bar wraps to two rows, and popovers span the screen width.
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
  - A dashed `Fig. N` chip, then the title in the board font with its kind in yellow chalk, then the description.
  - Then either a line-art sketch (function graph with axes and labelled points, timeline, or steps) or a KaTeX equation that scales with the board (1.9–3.5rem).
  - The figure is centered vertically on the board. Below `lg` the board grows to fit its figure, so there is one scroll area instead of nested ones.
  - The empty board shows a hand-drawn stick of chalk rather than a stock icon.
- **Figures and Favorites** (formerly History and Pinned): index cards, with a heavier blue rule under the heading (`--card-rule`), like a real index card. Red stays reserved for "live".
  - The current item is `aria-current`, accent-filled and semibold, with a chevron.
  - The board's star button (named "Favorite", `aria-pressed`) adds the current figure to Favorites. The star fills when the figure is one.
- **Transcript:** a paper card with a warm shadow and `.paper-lines`, set in Newsreader.
  - Earlier lines are `--muted-foreground`. The newest line is `--foreground` at weight 560, so it stands out at a glance. Interim text is italic and `aria-hidden`.
  - The transcript stays pinned to the newest line, including through resizes and rotation. If the student scrolls up, a **Jump to newest** button appears.
  - **Clear** can be undone for 10 seconds, from a bar at the foot of the transcript.
  - Highlights are `.hl-term` (mint, 600) and `.hl-formula` (amber, mono).
- **Alerts:** full-width under the top bar, with a warning icon and a **Try again** button that restarts listening. Meanwhile the transcript's empty state says listening is off.
- **Sign-in:** a paper card topped with a strip of chalkboard carrying the tagline in chalk.

- **Highlight key phrases toggle:** when on, saturated yellow (`--toggle-hl`) with near-black text, plus a darker edge so it stands out on the bar.
  - Yellow stays the brightest, most distinct hue under every common colour-vision deficiency.
  - The on state is also a fill, a border and bold text, never colour alone.
- **Classes:** managed on the dashboard (see Pages and flow).
  - Each class keeps its own figures and favorites on this device (`class-visuals:<id>` in localStorage), parsed back through a zod schema.
  - Transcripts are never saved.
  - The shape mirrors the `classes` table, so it can move to the database later.

## Motion

Everything is gated on `prefers-reduced-motion: no-preference`:
- A new figure rises 0.5rem as it arrives (220ms, expo-out). It replays on figure change.
- The live dot pings.
- Buttons and list items use `transition-colors`.
