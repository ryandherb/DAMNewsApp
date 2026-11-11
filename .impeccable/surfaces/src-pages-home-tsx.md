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

FORM: Engineering Pad, green engineering computation pads and quadrille lab notebooks. The user switched to the rolled card after first building Open Caption. seed:08ccff04589a7bb4

THESIS: The lecture is a lab notebook. Visuals are drafted onto graph paper as they're spoken, and the transcript is written on a ruled notebook page beside them. This rejects the category's flat two-panel dashboard.

OWN-WORLD:
- Light: pale green engineering-pad ground with a faint quadrille grid. The notebook page is near-white with blue ruled lines and a red margin rule. Ink is near-black green.
- Ink blue appears only on things you can press.
- A yellow highlighter marks terms, and formulas are boxed in mono.
- Dark: a night pad (near-black green, faint grid) with an amber accent.
- Type: Atkinson Hyperlegible Next, plus Mono for figure numbers and data.

STORY: The student sees the newest line on the notebook page, marked by a dot in the red margin, and the numbered figure being drawn on the graph paper beside it.

FIRST VIEWPORT:
- A top bar holds the name, the live status, and the controls.
- On the left, the stage on graph paper: a figure numbered "Fig. 4" with its title and description, then the drawing, then history and pinned items.
- On the right, the notebook column: ruled lines that scale with text size, and a red margin rule with a live-line dot.
- On phones, the stage sits above the notebook.

SIGNATURE: The ruled notebook transcript, whose lines stay aligned at every text size, plus numbered figures on the graph-paper stage.

RISK: The grid and rules must stay faint enough to never compete with text.
