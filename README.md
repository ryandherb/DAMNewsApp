# DAMNewsApp
The Convergent TX DAM news app for fall 2026

## Lecture Transcription

Deaf, hard-of-hearing and low-vision students can miss what a lecturer says and what they draw on the board. The app listens to the lecture, shows a live transcript in large, high-contrast text, and rebuilds the lecturer's visuals (graphs, equations, timelines) on the student's screen.

### What works today

| Piece | Status | Where |
|---|---|---|
| Live transcript, highlighting, text size, dark mode | Working (Chrome or Edge) | `src/features/speech`, `transcript`, `highlights`, `theme`, `pages/Home.tsx` |
| Design: graph-paper stage and notebook transcript | Working | [DESIGN.md](DESIGN.md), `src/App.css` |
| **Detection Agent**: decides *when* a visual belongs on screen | Working: offline rules classifier, or Gemini with `GEMINI_API_KEY` | `src/detection/` ([PROGRESS.md](src/detection/PROGRESS.md)) |
| **Information Agent**: picks subject, template, static/dynamic, new or update | Working: offline heuristic, or Claude with `ANTHROPIC_API_KEY` | `src/features/pipeline/information/` |
| **Templates**: math formula, math graph, econ graph, history timeline | Working, and seeded in the database | `src/features/pipeline/templates/`, `supabase/migrations/` |
| **Generation Agent**: fills the chosen template | Working: Gemini with `GEMINI_API_KEY` (model set by `GENERATION_MODEL`); without a key, a **demo placeholder** (fixed example per template, labelled on screen). Lecture notes not yet | `src/features/pipeline/generation/`, contract in [docs/pipeline-handoff.md](docs/pipeline-handoff.md) |
| **Pipeline server + WebSocket**: transcript in, validated visuals out | Working | `server/`, protocol in `src/features/protocol/`, client in `src/features/live/` |
| Rendering graph and timeline visuals | Not started (formulas render) | TEC-20 |
| Database: accounts, classes, sessions, visuals, notes, usage | Schema and tests done | `supabase/` |

**How the agents connect, field by field, with a worked example per template: [docs/pipeline-handoff.md](docs/pipeline-handoff.md).**

### Run it

```sh
npm install
npm run dev
```

Open the printed `localhost` URL in **Chrome or Edge**, press **Start listening**, and allow the microphone.

| Command         | What it does                   |
| --------------- | ------------------------------ |
| `npm run dev`   | Starts Vite (the page) and the pipeline server (`server/`, port 8787) together; Vite forwards `/ws` to the server |
| `npm start`     | Runs the production server: serves `dist/` and `/ws` on `PORT` (what Render runs) |
| `npm test`      | Runs the tests |
| `npm run typecheck` | Type-checks without building |
| `npm run build` | Type-checks and builds `dist/` |
| `npm run eval`  | Scores the Detection Agent on labeled transcripts (`-- --classifier=rules\|live`) |
| `npm run demo:detection` / `demo:detection:web` | Detection demos in the terminal or a web page |

API keys go in environment variables, never in code: `GEMINI_API_KEY` (Detection and Generation) in `src/detection/.env` (copy `src/detection/.env.example`) or the server environment, and `ANTHROPIC_API_KEY` for the Information Agent's model. Without them, every agent uses its offline fallback; for Generation that is the labelled demo placeholder.

### How the page talks to the server

The browser does speech-to-text itself, so only text crosses the network. The page opens **one WebSocket** at `/ws` on its own origin:

```
page ──session.start, transcript.segment──▶ server: Detection → Information → Generation → validate
page ◀──session.status, visual.upsert, visual.retract (each with seq)── server
```

- The client never sees Detection signals or Information decisions, only finished, validated visuals.
- Every server event has an increasing `seq`. After a dropped connection the page reconnects and sends the last `seq` it applied, and the server replays what it missed.
- To watch it, open DevTools → Network → WS → `ws`, which shows every frame.
- Server logs are JSON (pino) with ids and timings, and never transcript text.

### Deploying (Render)

One Render **Web Service** hosts both the page and the socket ([render.yaml](render.yaml)). In the Render dashboard choose New → Blueprint, then pick this repo. Add `ANTHROPIC_API_KEY` / `GEMINI_API_KEY` in the dashboard if you want the model-backed agents; without them every stage uses its offline fallback. The free plan sleeps after 15 minutes idle, so the first visit takes about a minute to wake it.

### Accessibility

- Text size control, remembered between visits
- The transcript is written on a ruled notebook page beside visuals drawn on graph paper
- Light theme by default; a Dark mode toggle switches to dark, remembered between visits
- Text meets WCAG AAA contrast (7:1); see [DESIGN.md](DESIGN.md) for the design system
- Screen readers announce finished text only, not words still being revised
- All controls work from the keyboard
- Auto-scroll follows the newest text and pauses when you scroll up; scroll back to the bottom to resume

### Key-phrase highlighting

Formulas and vocabulary terms are marked in the live transcript as they are spoken. Terms are bold and underlined; formulas are monospace and boxed, so neither relies on color. The "Highlight key phrases" button turns it off, and the choice is remembered.

Detection runs in the browser (`src/features/highlights/`) and uses only phrasing cues, such as operator words ("equals", "squared") and definition phrases ("is called", "we call this"), never subject-specific word lists. It deliberately favors precision over recall, so some formulas and terms go unmarked. A phrase at the very end of in-progress speech is held back until more words arrive, to avoid flicker. Test sentences live in `fixtures/phrases/cases.json`.

### Known limits

- **Privacy and internet:** this uses the browser's Web Speech API. Chrome sends audio to Google for recognition, so it needs a connection and isn't private.
- **Browsers:** best in desktop Chrome or Edge. Other browsers may show a "not supported" message.
- **Secure pages only:** the microphone works only on `localhost` or HTTPS, so opening the built file directly won't work.
- **Mic distance:** accuracy drops with distance from the speaker, and a laptop mic at the back of a lecture hall will do noticeably worse than one nearby. Demo close to the speaker or with an external mic. The real product's core scenario depends on this, so test any later speech engine against it.

### Code layout

Code is grouped by feature under `src/features/`, each with its own `components/` and `utils/` folders as needed:

- `src/features/transcript/`: pure logic that merges recognition results into timestamped segments
- `src/features/speech/`: wraps the browser API, including auto-restart when Chrome ends a session
- `src/features/highlights/`: the local key-phrase tagger (`utils/tagPhrases.ts`) and the component that marks spans
- `src/features/visuals/`: prototype visual stage and its state
- `src/features/pipeline/`: the server-side pipeline, shared by the Detection, Information, and Generation agents. Pure TypeScript, no React or browser APIs.
  - `templates/`: the Templates catalog (math formulas, math graphs, econ graphs, history timelines), their zod payload schemas, and `validateTemplatePayload`, which the Generation Agent runs on everything it fills
  - `information/`: the Information Agent. Given the Detection Agent's trigger, it picks subject, template, static/dynamic, and create vs. update. `createModelInformationAgent` asks a model and falls back to the offline `createHeuristicInformationAgent` on timeout. `anthropicModel.ts` is the Claude adapter and is **server-only** (needs `ANTHROPIC_API_KEY`); nothing in the UI imports it yet. Test cases live in `fixtures/information/cases.json`.
  - **Hand-off to Detection and Generation:** see [docs/pipeline-handoff.md](docs/pipeline-handoff.md) for each stage's input and output, and [fixtures/pipeline/handoff-examples.json](fixtures/pipeline/handoff-examples.json) for a worked example per template. `informationContextFromDetection` turns a Detection signal into the Information Agent's input.
- `src/detection/`: the Detection Agent: transcript window, prefilter, classifier (rules or Gemini), and its eval and demos. Server-only LLM code is not exported from `index.ts`.
- `src/pages/`: the sign-in and lecture screens; `src/App.tsx` holds the routes
- `src/tests/`: app-level tests

## Database (Supabase)

The database runs locally through the Supabase CLI, which needs Docker Desktop running.

| Command                        | What it does                                                                   |
| ------------------------------ | ------------------------------------------------------------------------------ |
| `npx supabase start`           | Starts the local database, Auth, Edge Functions and Studio                     |
| `npx supabase db reset`        | Rebuilds the local database from `supabase/migrations/` (wipes local data)     |
| `npm run db:test`              | Runs the database tests in `supabase/tests/`                                   |
| `npm run db:types`             | Regenerates `src/features/db/database.types.ts`; run after every migration     |
| `npx supabase functions serve` | Runs the Edge Functions in `supabase/functions/` with live logs                |

- Copy `.env.example` to `.env` and fill it in from the output of `npx supabase start`. Never commit `.env`.
- Each schema change is a new file in `supabase/migrations/`. Don't edit a migration after it's merged.
- Only run `npx supabase db push` from `main`, after a PR merges: it changes the shared hosted database.
- Audio and transcripts are never stored (see CLAUDE.md). The database holds accounts, classes, lecture sessions, generated visuals, lecture notes and usage metadata.
