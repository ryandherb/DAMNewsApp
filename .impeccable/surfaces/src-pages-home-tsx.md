---
version: 1
slug: "src-pages-home-tsx"
primary_target: "src/pages/Home.tsx"
related_targets: ["src/pages/Auth.tsx"]
---

# Live lecture screen (Home) + sign-in

Scope: `src/pages/Home.tsx` and its visual stage. `src/pages/Auth.tsx` and `NotFound.tsx` inherit the same world.
Mode: Operate.
Audience: deaf, hard-of-hearing, and low-vision students in a live lecture, on a laptop or a phone with equal priority.
Task: glance at the screen, catch the newest words and the current visual within a second, step back through earlier visuals, pin them, and save them.
Constraints: AAA text contrast in both themes, text size up to 400%, keyboard and screen reader support, reduced motion, no color-only meaning.

## Direction contract

FORM: Open Caption, broadcast open captions and roll-up caption blocks. Pick card. seed:08ccff04589a7bb4

THESIS: Captions the way deaf viewers already read them. The transcript is a solid black caption block, the same in both themes, rolling up at giant size along the bottom of the screen, with the visual stage above it. This rejects the category default of two equal side-by-side panels behind a side rail.

OWN-WORLD:
- Off-white ground (#f4f4f0) in light, near-black (#0d0d0d) in dark. White or #161616 panels with 3px ink rules.
- The caption block is pure #000 with white Atkinson Hyperlegible Next type and a yellow (#ffd60a) top edge.
- Yellow marks key phrases inside the captions and live state. Elsewhere, black primary buttons in light and yellow in dark.
- One family: Atkinson Hyperlegible Next, chosen because it was designed for low-vision readers.

STORY: The student sees that the app is live, reads the newest caption line, then glances up at the visual it refers to.

FIRST VIEWPORT:
- A top bar holds the name, the live status, start/stop, text size, and highlight controls.
- The visual stage fills the middle: the figure on the left, history and pinned items on the right.
- The caption block spans the full width at the bottom, about 40% of the height. The newest final line is brightest, older lines are dimmer, and interim words get a dashed underline.

SIGNATURE: The roll-up caption block. On the sign-in page, its header is a small caption block that states what the product does.

RISK: Familiar. It earns its place through craft and type, not novelty.
