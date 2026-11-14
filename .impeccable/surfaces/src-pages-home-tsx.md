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

FORM: Lecture Hall. A chalkboard in a wooden frame, index cards, and a lined paper handout on a desk the pale green of a classroom wall. Pinned by the team's spec (2026-11-14), replacing Engineering Pad; full spec in DESIGN.md.

THESIS: The screen is the lecture hall itself. What the professor draws goes on the chalkboard, the student's notes are a lined handout, and earlier figures are index cards. This rejects the category's flat two-panel dashboard.

OWN-WORLD:
- Light only (no dark mode): pale-green desk with faint grain, dark green slate board in a wood frame, chalk-white strokes, yellow chalk for labels, warm paper with faint blue rules.
- Green marks only the primary action; brick red only means live.
- Terms are mint-highlighted and bold; formulas are amber and monospace.
- Type: sans-serif and student-chosen per region. Defaults are Atkinson Hyperlegible Next (UI, transcript), Lexend (chalkboard) and Atkinson Hyperlegible Mono (figure numbers, counters, formulas). Inter, Fraunces and the Caveat handwriting face were dropped.

STORY: The student glances down, reads the newest line on the handout, and sees the professor's figure redrawn in chalk on the board beside it.

FIRST VIEWPORT:
- The dashboard comes first: class cards. Opening one gives the lecture page, whose top bar has ← Classes, the class name, the live status, Highlight, Display and the primary action.
- Left, the chalkboard: toolbar, then a "Fig. N" chip, the title in chalk handwriting, the description, and the drawing or equation.
- Middle, History and Pinned index cards.
- Right, the transcript handout, with ruled lines that scale with text size.
- On phones, the board sits above the handout.

SIGNATURE: Figures redrawn in chalk on a framed board, beside a lined handout whose rules stay aligned at every text size.

RISK: Texture (grain, chalk roughness, rules) must stay faint enough never to compete with text, and the handwriting face must stay large enough to read at a glance.
