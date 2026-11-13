# DAMNewsApp
The Convergent TX DAM news app for fall 2026

## Lecture transcription demo

Visually impaired students, especially at the back of a classroom, can miss what a lecturer shows visually: graphs, diagrams, equations. The long-term goal is an app that turns lecture speech into those visuals ("sound-to-graph").

This demo is the first slice: **live voice transcription** in large, high-contrast text. It doesn't generate any visuals yet.

### Run it

```sh
npm install
npm run dev
```

Open the printed `localhost` URL in **Chrome or Edge**, press **Start listening**, and allow the microphone.

| Command         | What it does                   |
| --------------- | ------------------------------ |
| `npm run dev`   | Starts the local dev server    |
| `npm test`      | Runs the tests                 |
| `npm run build` | Type-checks and builds `dist/` |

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
- `src/App.tsx`: the UI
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
