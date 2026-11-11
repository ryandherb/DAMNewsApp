# Design

The look is **Open Caption**: captions the way deaf and hard-of-hearing viewers already read them on broadcast TV. The tokens live in `src/App.css`. Product context lives in [PRODUCT.md](PRODUCT.md).

## Principles

- **The caption block is the signature.** It's solid black with white type and a 6px yellow top edge, and it looks the same in light and dark themes. Use it only for live speech, or (on sign-in) to state what the product does.
- **AAA text contrast everywhere.** Every text token meets 7:1 on the surface it sits on. Structural lines meet at least 3:1.
- **Never rely on one cue.** State is shown by shape, text, or position as well as tone:
  - Live status is a solid dot; stopped is a hollow ring.
  - Disabled buttons get a dashed edge.
  - Toggles and the current item invert, and the current item also gets a drawn marker.
  - Interim caption words get a dashed underline.
  - Terms are yellow-backed and bold; formulas are boxed monospace.
- **The student controls presentation.** Text size (100–400%), highlighting, and theme (match device, light, dark) all persist.

## Color tokens

| Token | Light | Dark | Use |
|---|---|---|---|
| `--ground` | `#f4f4f0` | `#0d0d0d` | page background |
| `--panel` | `#ffffff` | `#171717` | top bar, figure, buttons |
| `--ink` | `#000000` | `#ffffff` | text |
| `--ink-2` | `#2e2e2e` | `#d4d4d4` | secondary text |
| `--rule` | `#000000` | `#a3a3a3` | 2–3px structure lines |
| `--rule-soft` | `#6b6b6b` | `#737373` | 1px dividers, empty-state dash |
| `--primary-bg` | `#000000` | `#ffd60a` | the one primary action (Start/Stop, Sign in) |
| `--selected-bg` | `#000000` | `#ffffff` | pressed toggles, current item |
| `--focus` | `#000000` | `#ffd60a` | 4px focus ring, 3px offset |

These caption tokens are the same in both themes:

| Token | Value | Use |
|---|---|---|
| `--cap-bg` | `#000` | caption background |
| `--cap-fg` | `#fff` | newest caption line and interim words |
| `--cap-old` | `#c9c9c9` | earlier caption lines |
| `--cap-edge`, `--mark-bg` | `#ffd60a` | top edge, region label, key-phrase marks |

Yellow is never used as text on a light background.

## Type

- **Faces.** Atkinson Hyperlegible Next for everything (drawn by the Braille Institute for low-vision readers). Atkinson Hyperlegible Mono for data only: counters, the text-size value, formulas, and demo credentials. Both load from Google Fonts in `index.html`, with a system-ui fallback.
- **Product UI.** Fixed rem sizes. Buttons are 1.0625rem/600, the primary is 800, and visual titles are 1.5–2rem/800.
- **Captions.** Captions are sized by the user (base 1rem × text size %), weight 600, line-height 1.3, and capped at 48ch per line.

## Components

- **Buttons.** At least a 3rem target, 2px rule, 0.5rem radius. Icon plus text, using the stroke icons in `src/components/Icon.tsx` (24px grid, 2.25 stroke). Below 48rem, the visual toolbar shows icons only; its text stays as the accessible name.
- **Top bar.** Shows the brand and live status, then the display options (highlight, text size, theme, clear), then the primary action. Below 48rem, the display options fold behind a **Display** button using `aria-expanded`.
- **Visual stage.** The figure panel (3px rule) leads with its title and text description, and the drawing follows. History and Pinned sit in a 15–20rem side column, which stacks below the figure under 56rem.
- **Caption block.** Takes 40% of viewport height on desktop and 42% on phones, scrolls internally, and auto-follows the newest line unless the user scrolls up.

## Motion

Only two things move, and neither runs under `prefers-reduced-motion`:

- A new figure rises 0.5rem as it arrives (220ms, expo-out).
- The live dot pulses.

Button state changes take 150ms.
