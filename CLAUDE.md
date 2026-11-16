# Visual Classroom Translation: Engineering Guide

Real-time system that listens to lecture audio and rebuilds the instructor's graphs, equations, tables, and flowcharts on the student's screen. This file covers how we build it. Stack: TypeScript, React, Node.

> Library and structure choices below are defaults. If the codebase diverges, the codebase wins; update this file.

## Architecture

Six pieces. The extraction pipeline is three agents, not one monolithic
"extractor" — each has a narrow job so prompts stay small and failures stay
debuggable.

```
                      ┌─────────── Database ───────────┐
                      │ accounts · auth · billing ·    │
                      │ classes/sessions · saved        │
                      │ Visual JSON + lecture notes     │
                      │ (never raw transcript/audio)    │
                      └────────────▲────────────────────┘
                                   │
Browser mic → [capture] → WebSocket│→ [STT adapter] → Detection Agent
   client                          │      server            │
                                   │              "surface a visual now"
                                   │                         ▼
   client  ◀── WebSocket ◀── [validator] ◀── Generation Agent ◀── Information Agent
 (renderer:                final graph +      fits subject/data      picks subject +
  Front End)                lecture notes      into chosen Template    template type
                                                                       (static/dynamic)
                                                                              │
                                                                        Templates
                                                                  (LaTeX formulas, math
                                                                   graphs, econ graphs,
                                                                   history timelines)
```

- **Front End (client):** `getUserMedia` + `AudioWorklet` capture, chunked (about
  1–3 s), streamed to the server; pure React renderer driven only by validated
  `Visual` objects. Also owns sign up/login, class and lecture-session management,
  and letting a user toggle back through previous lectures. Lives in a hook/worklet
  outside React's render cycle; always stop tracks on unmount.
- **Server (Node):** WebSocket gateway, per-session pipeline, provider adapters,
  validation, entitlement checks.
- **Detection Agent (server):** watches the live transcript and decides *when* a
  visual should be generated — the trigger stage, before any template is chosen.
- **Information Agent (server):** on that trigger, classifies *what* to generate:
  subject, template type, and static vs. dynamic. Chooses from `Templates`.
- **Templates:** the catalog `Information Agent` picks from — LaTeX math formulas,
  math graphs, econ graphs, history timelines. Maps onto the `Visual` schema's
  discriminated union below; static/dynamic is a property of the instance, not a
  separate type.
- **Generation Agent (server):** fits the transcript content into the
  `Information Agent`'s chosen template and returns the final graph plus lecture
  notes to the Front End.
- **Database:** accounts, auth, billing, classes, and lecture sessions. Per
  session, persists the generated `Visual` JSON and lecture notes only — never the
  raw transcript or audio (keeps the ephemeral-transcript rule in "Privacy and
  security" below). Handles auth at login and writes the user record at account
  creation.

Status: `Detection Agent` (`src/detection/`), `Information Agent` and `Templates`
(`src/features/pipeline/`) and the `Database` schema (`supabase/`) exist. The
Node server (`server/`) runs the pipeline per session behind one WebSocket (`/ws`,
protocol in `src/features/protocol/`, client in `src/features/live/`). STT is
currently the browser's Web Speech API, so the client sends final transcript
segments, not audio. The `Generation Agent` (`src/features/pipeline/generation/`)
fills templates with Gemini when `GEMINI_API_KEY` is set, and falls back to a labelled
demo placeholder without it. Lecture notes aren't generated yet (that needs a protocol
field), and graph/timeline rendering doesn't exist yet. With `SUPABASE_URL` and `SUPABASE_SECRET_KEY` set, the server verifies the
student's token at `session.start` and saves each lecture and its visuals to their
class; the browser manages classes and favorites ([docs/saving-lectures.md](docs/saving-lectures.md)). How the stages connect:
[docs/pipeline-handoff.md](docs/pipeline-handoff.md).

### Contracts

- Server → client events: `visual.upsert`, `visual.retract`, `session.status`. Every event carries a monotonically increasing `seq` so clients can detect gaps and resume after reconnect.
- Visuals are keyed by `id`; `upsert` is idempotent. `Information Agent` and
  `Generation Agent` receive recent transcript plus the current visuals so they can
  *update* a graph instead of duplicating it.
- STT, Detection, and extraction providers sit behind interfaces so they can be
  swapped and faked in tests:

```ts
interface SpeechToText {
  stream(audio: AsyncIterable<AudioChunk>, signal: AbortSignal): AsyncIterable<TranscriptSegment>;
}
interface DetectionAgent {
  shouldGenerate(ctx: DetectionContext, signal: AbortSignal): Promise<boolean>;
}
interface VisualExtractor {
  // Information Agent (classify subject/template/static-dynamic) + Generation
  // Agent (fit content into the chosen template) combined behind one interface.
  extract(ctx: ExtractionContext, signal: AbortSignal): Promise<ExtractionResult>;
}
```

## Repo layout

### Today: single Vite app, organized by feature

```
src/
  main.tsx, App.tsx, index.css   # entry point, routes, Tailwind tokens (see DESIGN.md)
  components/ui/                 # shadcn-style primitives (Button, Card, Separator)
  lib/utils.ts                   # cn() class helper
  features/
    <feature>/
      <feature-level modules>    # hooks, state/reducers, types.ts
      components/                # React components for this feature
      utils/                     # pure helpers (no React, no DOM)
      *.test.ts(x)               # unit/component tests, next to the feature root
  tests/                         # app-level tests (e.g. App.test.tsx)
fixtures/                        # test data, e.g. fixtures/phrases/cases.json
```

Current features:

- `features/speech/`: `useSpeechRecognition.ts`, the Web Speech API hook (auto-restart when Chrome ends a session).
- `features/transcript/`: `transcript.ts`, pure logic that merges recognition results into timestamped segments.
- `features/highlights/`: key-phrase tagging. `utils/` holds the taggers (`tagPhrases`, `formulaTagger`, `termTagger`, `mergeSpans`); `components/HighlightedText.tsx` marks spans; `types.ts` holds shared span types.
- `features/display/`: the student's fonts and sizes per region (transcript, chalkboard, interface), the resizable chalkboard split, and the Display panel.
- `features/classes/`: classes the student files lectures under (local store shaped like the `classes` table) and the add-class form. Pages: `pages/Dashboard.tsx` (class cards, after sign-in) and `pages/Home.tsx` (one class's lecture, at `/class/:classId`).
- `features/visuals/`: prototype visual stage. `visualsState.ts` (reducer + selectors), `sampleVisuals.ts`, and `components/` (`VisualStage`, `VisualFigure`).
- `features/pipeline/`: server-side pipeline, pure TS. `templates/` (catalog, zod payload schemas, `validateTemplatePayload`) and `information/` (Information Agent: heuristic, model, and `informationContextFromDetection`). `anthropicModel.ts` is server-only.
- `features/protocol/`: the WebSocket message schemas (zod) shared by client and server.
- `features/saved/`: which data source the app uses (`DataProvider`, `useData`): this device's storage by default, or the signed-in student's account (`createDatabaseData`). See [docs/saving-lectures.md](docs/saving-lectures.md).
- `features/live/`: the client end of the socket. `liveConnection.ts` (reconnect, queue, `seq` resume) and `useLiveSession.ts`, the only code that touches the socket.
- `server/` (top level, never imported by client code): the Node pipeline server. One `PipelineSession` per lecture, `liveSocket.ts` for `/ws`, `staticFiles.ts` serves `dist/` in production. Import Detection modules directly, not from `src/detection/index.ts`, because that also exports React components.
- `src/detection/` (outside `features/`, kept as merged): the Detection Agent. Import from its `index.ts`; server-only LLM code isn't exported there.

Rules:

- New code goes in a feature folder; don't add loose files to `src/`. Only app wiring (`App.tsx`, `main.tsx`) lives at the top level.
- Cross-feature imports are fine but keep them one-way (e.g. `speech → transcript`, never back). If two features need the same code, move it into the feature that owns it or a new one; don't create cycles.
- Put feature tests next to the feature (`features/<feature>/*.test.ts`); put tests that render the whole app in `src/tests/`.

### Target: npm workspaces

When the server is added, this becomes npm workspaces: `client/`, `server/`, `shared/`. The current `src/` moves into `client/src/`, keeping the same `features/` layout.

- `client → shared` and `server → shared` only. Never import between `client` and `server`.
- `shared/` holds zod schemas, inferred types, the event protocol, and pure helpers (e.g. `describeVisual`). **Schema is the single source of truth**; infer types with `z.infer`, don't hand-write parallel types.
- Change order for any feature: schema → server → client → fixtures/tests.

## The Visual schema

Discriminated union on `type`: `graph`, `equation`, `table`, `flowchart`. Every visual has `id`, `confidence` (0–1), `sourceSpan` (transcript timestamps), and the file carries a `schemaVersion`. Bump the version on any breaking change.

**Validation is two layers, both required before anything reaches state or the renderer:**
1. Structural: `schema.safeParse`. Bound everything (max curves, max points, max table size, max string length). Reject `NaN`/`Infinity`.
2. Semantic: LaTeX must parse in KaTeX with `throwOnError: true`; axis ranges must be ordered and finite; flowchart edges must reference existing nodes.

Invalid output gets at most one repair retry, then is dropped. Never render a best-effort guess from invalid data.

## LLM extraction

- Treat model output **and** transcript text as untrusted input. The model has no tools; its only job is to emit JSON matching the schema.
- Use structured output / JSON mode, low temperature, small model, tight prompt. Keep prompts in versioned files, not inline strings.
- Every call has a timeout and an `AbortSignal` tied to the session; abort in-flight calls when the session ends.
- Retry only on transient errors, with backoff and a cap. Dedupe by content hash so retries and overlapping windows don't create duplicate visuals.
- Low confidence → emit nothing or an explicit "uncertain" state. Never fabricate details for ambiguous references ("this curve here").

## TypeScript

- `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`. No `any`; use `unknown` at boundaries and parse it.
- Discriminated unions with exhaustive `switch` (`default: assertNever(x)`). Prefer string-literal unions over `enum`.
- Default or named exports are both fine. ESM throughout. Small modules with one responsibility.
- Expected failures in the pipeline (bad LLM output, provider timeout) are typed results (`{ ok: true, value } | { ok: false, error }`), not thrown exceptions. Throw only for programmer errors and truly unexpected states. Never swallow errors silently.
- `@ts-expect-error` with a reason; never `@ts-ignore`.

## React

- Function components and hooks. Visual state is a `useReducer` (or small store) keyed by visual `id`; history and pinned lists are *derived*, not duplicated state.
- No effects for derived values. Memoize expensive SVG output; keep renderers pure (props in, SVG/JSX out).
- Graphs render as SVG. Equations render through a single KaTeX wrapper with `trust: false` and size/expansion limits. That wrapper is the **only** place `dangerouslySetInnerHTML` is allowed.
- Reconnect handling lives in one hook that consumes `seq`; components never talk to the socket directly.

## Node / server

- Audio and transcript streams are async iterables with bounded queues and backpressure. No unbounded buffers.
- Per-session state is encapsulated in a session object with a TTL; no module-level mutable state.
- Config comes from environment variables, validated with zod at startup (fail fast). Secrets never appear in code, logs, or fixtures.
- Structured logging (pino). Log ids, durations, token counts, and stage latencies. **Never log audio or transcript content.**
- Authenticate and rate-limit at WebSocket upgrade. Handle graceful shutdown (drain sessions, abort in-flight calls).
- Entitlement checks (usage limits, premium-only features) are enforced server-side, never trusted from the client.

## Privacy and security (technical requirements)

- Raw audio is processed in memory and not persisted. Transcripts are ephemeral.
  The `Database` (accounts, billing, classes, lecture sessions) persists the
  generated `Visual` JSON and lecture notes only — never the raw transcript or
  audio, no exceptions for debugging or analytics.
- The recording-policy acknowledgment is checked server-side at session start.
- TLS everywhere. Validate all inbound WebSocket messages with the same schema layer as everything else.
- Auth happens at login against the `Database`; account creation writes the user
  record there. Billing/entitlement data lives in the `Database` and is checked
  server-side (see "Entitlement checks" under Node/server) — never trust a client-
  reported plan or usage count.

## Accessibility (engineering requirements)

Target WCAG 2.1 AA.

- Every visual renders inside a `<figure>` with a text alternative from `describeVisual(visual)`, a **deterministic** function in `shared/` (not LLM-generated), e.g. "Parabola opening upward, vertex at (2, −1)".
- Keyboard-operable everything (pin, history navigation, save). Visible focus, no color-only meaning, respect `prefers-reduced-motion`.
- `eslint-plugin-jsx-a11y` on; run axe checks in component tests.

## Testing

- **Vitest** for all workspaces, **React Testing Library** (query by role) for components.
- No network in unit tests. Use deterministic fake `SpeechToText` and `VisualExtractor` implementations.
- Fixture-driven: `fixtures/transcripts/*.json` paired with expected visuals, across calculus, physics, econ, and stats.
- Adversarial fixtures: ambiguous pointing language, fast or garbled speech, malformed or hostile LLM JSON, invalid LaTeX, oversized payloads.
- Property tests (`fast-check`): any schema-valid `Visual` renders without throwing and produces a non-empty description.
- Real-model accuracy evals are a separate script (`npm run eval`), not part of the default test run. Track accuracy over time; it's the main quality metric.

## Performance

Instrument every stage (capture → STT → extract → validate → render) with timings before optimizing. Starting budget: STT ≤ 1 s, extraction ≤ 1.5 s, render ≤ 100 ms, so a spoken visual appears within a few seconds. Prefer incremental updates over waiting for complete sentences.

## Working in this repo

- Before declaring a task done, run `npm run typecheck && npm test`.
- Small, focused commits (conventional commit style). Don't mix refactors with behavior changes.
- Don't add a dependency without saying why; prefer platform APIs and check client bundle impact.
- Ask before: reordering pipeline stages, swapping a provider, adding persistence, or changing the event protocol.
- Never: commit secrets, log transcript or audio content, render unvalidated LLM output, use `any`, or use `dangerouslySetInnerHTML` outside the KaTeX wrapper.

## Commands

<!-- Update to match package.json once scaffolded -->
```
npm run dev         # client (Vite) + server (server/, :8787); Vite proxies /ws
npm start           # production server: dist/ + /ws on $PORT
npm run typecheck
npm test
npm run eval        # real-model accuracy evals (not in CI by default)
```
