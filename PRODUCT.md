# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Students with disabilities sitting in large lecture halls, served equally:

- **Deaf and hard-of-hearing students** who can't hear the lecturer. They rely on the live transcript.
- **Low-vision students**, often seated far from the board. They rely on large, adjustable text and on visuals rebuilt on their own screen.

They use the app during a live lecture, on a laptop on the desk or a phone or tablet propped up. Both device types matter equally. Their attention is split between the lecturer, the board, and the screen, so every glance at the app has to pay off immediately.

## Product Purpose

The app listens to lecture audio and does two things live: it shows a running transcript, and it rebuilds the instructor's graphs, equations, timelines, and other visuals on the student's screen. Success means a student who can't hear or can't see the board keeps up with the lecture in real time and leaves with the visuals and notes saved.

## Positioning

Captioning tools only give words. This product also turns spoken visual content ("demand shifts right", "x equals negative b plus or minus…") back into the visual itself, in the student's own text size and contrast.

## Operating Context

- A student signs in, starts listening at the beginning of a lecture, and leaves it running for 50 to 90 minutes.
- They glance at it repeatedly instead of reading it continuously.
- They can step back through earlier visuals, pin the important ones, and save them.
- Later they toggle back through previous lectures (planned).

## Capabilities and Constraints

- Today, transcription uses the browser's Web Speech API, so Chrome or Edge is required.
- Visuals come from a server pipeline (Detection, Information, and Generation agents) that is still being built. The visual stage currently runs on sample visuals.
- Visual kinds: graph, equation (KaTeX), table, flowchart, timeline, concept map, term card.
- Key-phrase highlighting marks terms and formulas in the transcript.
- Text size is adjustable from 100% to 400% and remembered between visits.
- Auth is a demo stub until the database exists.
- Stack: React 19, Vite, Tailwind CSS v4 (tokens in `src/index.css`), shadcn-style primitives, lucide icons, React Router.

## Brand Commitments

- The on-screen name is "Lecture Transcription" until the team picks a name.
- High contrast is binding: AAA-level text contrast, large type, and thick visible focus rings. The palette, type, and layout themselves may be redesigned.
- Light (the cream "lecture hall" desk) is the default for everyone, regardless of device setting. Dark mode is opt-in through a toggle and remembered.

## Evidence on Hand

There are no testimonials, user counts, or institutional partners. Never fabricate them.

## Product Principles

1. Every glance pays off. The newest words and the current visual are always findable in under a second.
2. Never rely on one sense or one cue. State is shown by shape, text, and position, not color or sound alone.
3. The student controls the presentation. Text size, highlighting, and dark mode are theirs and persist.
4. Honest about uncertainty. Interim or low-confidence content looks provisional, and nothing is guessed.

## Accessibility & Inclusion

The target is WCAG 2.1 AA overall, and AAA (7:1) for body and transcript text. The app must work with:

- the keyboard alone
- screen readers (only finalized transcript text is announced)
- 400% text size
- the `prefers-reduced-motion` setting
