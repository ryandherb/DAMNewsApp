<div align="center">

# Lecture Transcription

**Live captions that also rebuild what the lecturer draws on the board.**

Graphs, equations and timelines, reconstructed on the student's own screen, in their text size and contrast, while the lecture is still happening.

![React 19](https://img.shields.io/badge/React-19-149eca)
![TypeScript strict](https://img.shields.io/badge/TypeScript-strict-3178c6)
![Node](https://img.shields.io/badge/Node-WebSocket%20server-339933)
![WCAG](https://img.shields.io/badge/WCAG%202.1-AA%20%2B%20AAA%20text-6f42c1)

[Quick start](#quick-start) · [How it works](#how-it-works) · [Status](#status) · [Development](#development) · [Docs](#documentation)

</div>

---

## The problem

In a 300-seat lecture hall, a deaf or hard-of-hearing student gets the words through captions but misses the board. A low-vision student in row 20 can hear the lecturer say "the demand curve shifts right" but can't see the curve. Captioning tools stop at text. They can't show the visual that the sentence is about.

## What it does

Lecture Transcription listens to the lecture and does two things live:

1. **Shows a running transcript** in large, high-contrast text that the student controls (their choice of font and size, key phrases marked).
2. **Turns spoken visual content back into the visual.** When the lecturer says *"x equals negative b plus or minus the square root of b squared minus 4ac, all over 2a"*, the student sees the rendered quadratic formula. When they say *"now shift the demand curve to the right"*, the graph that's already on screen updates instead of a duplicate appearing.

The goal is that the student leaves with the lecture's visuals and notes saved to their account. **Audio and transcripts are never stored.**

> **Where it is today:** the full pipeline runs end to end. Speech becomes transcript, the agents detect a visual moment, pick a template, and fill it with the lecture's own content (Gemini). Formulas render on screen. Rendering for graphs and timelines, lecture notes, and saving to the account are next. See [Status](#status).

### Who it's for

- **Deaf and hard-of-hearing students**, who rely on the transcript.
- **Low-vision students**, often seated far from the board, who rely on large adjustable text and visuals rebuilt on their own screen.

Both groups use it on laptops, tablets and phones for 50–90 minute lectures. They glance at it between watching the lecturer and taking notes, so the newest words and the current visual must always be findable in under a second.

## Highlights

- 🎙️ **Live transcript.** Speech-to-text runs through the browser, so only text is sent to our server.
- 🧠 **Three-agent pipeline.** Detection decides *when* a visual belongs on screen, Information decides *what* kind, and Generation fills a validated template.
- 🔁 **Updates instead of duplicates.** Follow-ups like "now shift it right" or "add 1991 to that" are detected as changes to the visual already on screen, not as new ones.
- 🛡️ **Nothing unvalidated reaches the screen.** Every visual passes a zod schema and semantic checks or it's dropped. LaTeX must parse in KaTeX, and graph curves are parsed by a small safe grammar (no `eval`) and must have finite values on the axis.
- 🤔 **Never guesses.** When the lecturer says something vague like "look at this curve here", the Generation Agent answers "not enough content" and shows nothing rather than inventing a visual.
- 🔌 **Runs without API keys.** Detection and Information have offline fallbacks, and Generation shows a labeled demo visual. If the model is rate-limited mid-lecture, detection keeps working.
- ♿ **Accessible by design.** Keyboard-only operation, screen-reader-friendly (only finalized text is announced), AAA text contrast, and no color-only meaning.

## Quick start

Requires Node and **Chrome or Edge** (the app uses the Web Speech API).

```sh
npm install
npm run dev
```

Open the printed `localhost` URL, press **Start listening**, and allow the microphone.

**Try it:** read [`demo/lecture-demo.txt`](demo/lecture-demo.txt) aloud. It's a two-minute mixed lecture (quadratic formula, a parabola, supply and demand with a curve shift, and a history timeline) where every visual cue fires reliably. Leave about 10 seconds between content lines. To watch the Detection Agent's decisions without a microphone, replay the script in the terminal:

```sh
npm run demo:detection -- demo/lecture-demo.txt --speed 0
```

**Optional model keys.** Without them, every stage uses its offline fallback; for Generation that's a labeled demo visual.

| Variable | Used by | Where |
|---|---|---|
| `GEMINI_API_KEY` | Detection and Generation agents | `src/detection/.env` (copy `src/detection/.env.example`) or the server environment |
| `GENERATION_MODEL` | Generation Agent (optional model override) | server environment |
| `GENERATION_TIMEOUT_MS` | Generation Agent (optional per-call timeout, default 10000) | server environment |
| `ANTHROPIC_API_KEY` | Information Agent | server environment |

Keys live in environment variables only, never in code.

## How it works

```
 Browser                                Server (Node)
┌──────────────────────┐               ┌────────────────────────────────────────────────────────┐
│ mic → Web Speech API │  transcript   │ Detection ──▶ Information ──▶ Generation ──▶ Validate  │
│                      │ ────────────▶ │ "visual now?"  subject +       fill the       zod +    │
│ React renderer       │   WebSocket   │                template        template       KaTeX    │
│ (validated visuals)  │ ◀──────────── │                                                        │
└──────────────────────┘ visual.upsert └────────────────────────────┬───────────────────────────┘
                                                                    │ visuals + notes only
                                                             ┌──────▼──────┐
                                                             │  Supabase   │
                                                             └─────────────┘
```

| Stage | Job | Implementation |
|---|---|---|
| **Detection Agent** | Watches a rolling window of the transcript and decides *when* a visual should appear. A regex prefilter skips small talk cheaply, and a classifier makes the call. | Gemini (`gemini-3.5-flash-lite`) with an offline rules classifier as the fallback. `src/detection/` |
| **Information Agent** | Picks the subject, the template, static or dynamic, and whether to create a new visual or update one already shown. | Claude with an offline heuristic fallback. `src/features/pipeline/information/` |
| **Templates** | The catalog the Information Agent chooses from: math formulas (LaTeX), math graphs, econ graphs and history timelines. | zod payload schemas plus `validateTemplatePayload`. `src/features/pipeline/templates/` |
| **Generation Agent** | Fits the lecture content into the chosen template, or answers "insufficient" when the transcript doesn't say enough. For an update it returns the whole revised visual. | Gemini (10 s timeout, `GENERATION_TIMEOUT_MS` to change), with a labeled demo placeholder when no key is set. `src/features/pipeline/generation/` |
| **Pipeline server** | One WebSocket per session: transcript in, validated visuals out. | `server/`, protocol in `src/features/protocol/` |

**Protocol.** The page opens one WebSocket at `/ws` on its own origin. It sends `session.start` and `transcript.segment`, and receives `session.status`, `visual.upsert` and `visual.retract`. Every server event carries an increasing `seq`. After a dropped connection the page reconnects with the last `seq` it applied, and the server replays what it missed. The client never sees intermediate agent decisions, only finished, validated visuals. To watch the traffic, open DevTools → Network → WS → `ws`.

How the agents connect field by field, with a worked example per template: **[docs/pipeline-handoff.md](docs/pipeline-handoff.md)**.

### Detection accuracy

The Detection Agent is scored against hand-labeled lecture snippets (`npm run eval`): 57 development cases and a 30-case holdout set. On 2026-11-14, cases / holdout:

| Classifier | Precision | Recall | Median latency |
|---|---|---|---|
| Gemini (live) | 100% / 100% | 100% / 100% | ~810 ms per call |
| Offline rules (fallback) | 94.7% / 68.4% | 87.8% / 68.4% | <1 ms |

These are our own labeled sets, not a public benchmark, and the holdout set is no longer fully blind. Method, caveats and next steps are in [src/detection/PROGRESS.md](src/detection/PROGRESS.md).

## Status

This is an early-stage project, built for the Convergent TX DAM program, fall 2026.

| Piece | Status |
|---|---|
| Live transcript, highlighting, fonts and sizes | ✅ Working (Chrome or Edge) |
| Design: "Lecture Hall" (class dashboard, chalkboard stage, lined-paper transcript) | ✅ Working ([DESIGN.md](DESIGN.md)) |
| Detection Agent | ✅ Working, with Gemini or offline rules |
| Information Agent | ✅ Working, with Claude or an offline heuristic |
| Templates (formula, math graph, econ graph, timeline) | ✅ Working and seeded in the database |
| Pipeline server and WebSocket protocol | ✅ Working |
| Database: accounts, classes, sessions, visuals, notes, usage | ✅ Schema and tests done; saving from a live session isn't wired up yet |
| Generation Agent | ✅ Working with Gemini; without a key, a labeled demo placeholder. Lecture notes not yet |
| Rendering graph and timeline visuals | 🚧 Not started; formulas render (TEC-20) |
| Browsing past lectures | 📋 Planned |

## Privacy

- **Audio and transcripts are never stored**, with no exceptions for debugging or analytics. The database holds accounts, classes, lecture sessions, generated visuals, lecture notes and usage metadata only.
- Server logs are structured JSON (pino) with ids and timings, never transcript text.
- Model output and transcript text are treated as untrusted input. Models have no tools, and their only job is to emit JSON that passes the schema.
- Billing and usage limits are enforced server-side, never trusted from the client.

> **Note:** speech recognition currently uses the browser's Web Speech API. Chrome sends audio to Google for recognition, so today's prototype needs a connection and isn't private end to end.

## Accessibility

Targets WCAG 2.1 AA overall and **AAA (7:1) for all text**. See [DESIGN.md](DESIGN.md).

- The student picks the font and size for the transcript (100–400%), the chalkboard (75–250%) and the buttons (100–150%), remembered between visits; sans-serif by default
- The chalkboard can be resized against the transcript, by dragging or from the keyboard
- Light theme only
- Fully keyboard-operable, with visible focus
- Screen readers announce finished text only, not words still being revised
- No color-only meaning: state is shown by shape, text or position too (for example, live is a solid dot and stopped is a hollow ring)
- Auto-scroll follows the newest text and pauses when you scroll up
- **Key-phrase highlighting:** terms are bold on a mint tint, and formulas are monospace on amber. The "Highlight key phrases" button turns yellow when on, which reads for every common colour-vision deficiency.

## Known limitations

- **Browsers:** best in desktop Chrome or Edge. Others may show a "not supported" message.
- **Secure origins only:** the microphone works only on `localhost` or HTTPS.
- **Mic distance:** accuracy drops with distance from the speaker. A laptop mic at the back of a hall does noticeably worse than one nearby, so demo close to the speaker or use an external mic.
- **Model rate limits:** on Gemini's free tier, detection falls back to offline rules after about 19 calls a minute. Visuals still appear, but highlights are less precise.

## Development

| Command | What it does |
|---|---|
| `npm run dev` | Starts Vite (the page) and the pipeline server (port 8787) together; Vite forwards `/ws` to the server |
| `npm start` | Runs the production server: serves `dist/` and `/ws` on `PORT` |
| `npm test` | Runs the test suite (Vitest + React Testing Library) |
| `npm run typecheck` | Type-checks without building |
| `npm run build` | Type-checks and builds `dist/` |
| `npm run eval` | Scores the Detection Agent (`-- --classifier=rules\|live`, `--set=cases\|holdout\|all`) |
| `npm run demo:detection` / `demo:detection:web` | Detection demos in the terminal or a web page |

Before opening a PR, run `npm run typecheck && npm test`. Engineering conventions (strict TypeScript, typed results instead of exceptions, validation rules, what never gets logged) are in [CLAUDE.md](CLAUDE.md).

### Project structure

```
src/
  pages/              sign-in, class dashboard, and lecture screens (App.tsx holds the routes)
  components/ui/      shadcn-style primitives (Button, Card, Popover, Separator)
  features/
    speech/           Web Speech API hook, auto-restarts when Chrome ends a session
    transcript/       merges recognition results into timestamped segments
    highlights/       local key-phrase tagger and the component that marks spans
    visuals/          visual stage, its state, and per-class saving
    display/          fonts and sizes per region, resizable chalkboard
    classes/          classes (local store shaped like the classes table)
    live/             WebSocket client: reconnect, seq replay
    protocol/         client/server message schemas
    pipeline/         server-side pipeline, pure TypeScript
      templates/      template catalog, zod payload schemas, validateTemplatePayload
      information/    Information Agent (model + offline heuristic)
      generation/     Generation Agent (Gemini) + demo placeholder
  detection/          Detection Agent: window, prefilter, classifiers, eval, demos
server/               Node pipeline server and WebSocket endpoint
supabase/             migrations, database tests, Edge Functions
fixtures/             labeled test data
demo/                 sample lecture scripts
```

### Database (Supabase)

The database runs locally through the Supabase CLI, which needs Docker Desktop running.

| Command | What it does |
|---|---|
| `npx supabase start` | Starts the local database, Auth, Edge Functions and Studio |
| `npx supabase db reset` | Rebuilds the local database from `supabase/migrations/` (wipes local data) |
| `npm run db:test` | Runs the database tests in `supabase/tests/` |
| `npm run db:types` | Regenerates `src/features/db/database.types.ts`; run after every migration |
| `npx supabase functions serve` | Runs the Edge Functions in `supabase/functions/` with live logs |

- Copy `.env.example` to `.env` and fill it in from the output of `npx supabase start`. Never commit `.env`.
- Each schema change is a new file in `supabase/migrations/`. Don't edit a migration after it's merged.
- Only run `npx supabase db push` from `main`, after a PR merges: it changes the shared hosted database.

### Deployment

One Render Web Service hosts both the page and the socket ([render.yaml](render.yaml)). In the Render dashboard choose **New → Blueprint** and pick this repo. Add `GEMINI_API_KEY` and `ANTHROPIC_API_KEY` in the dashboard for the model-backed agents. The free plan sleeps after 15 minutes idle, so the first visit takes about a minute to wake it.

## Documentation

| Doc | What's in it |
|---|---|
| [PRODUCT.md](PRODUCT.md) | Users, purpose, positioning and product principles |
| [DESIGN.md](DESIGN.md) | The "Lecture Hall" design system and contrast rules |
| [docs/pipeline-handoff.md](docs/pipeline-handoff.md) | Each pipeline stage's input and output, with worked examples |
| [src/detection/PROGRESS.md](src/detection/PROGRESS.md) | Detection Agent status, eval results and next steps |
| [CLAUDE.md](CLAUDE.md) | Engineering guide: architecture, contracts, validation, testing |
