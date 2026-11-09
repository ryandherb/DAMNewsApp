# Visual Classroom Translation: Engineering Guide

Real-time system that listens to lecture audio and rebuilds the instructor's graphs, equations, tables, and flowcharts on the student's screen. This file covers how we build it. Stack: TypeScript, React, Node.

> Library and structure choices below are defaults. If the codebase diverges, the codebase wins; update this file.

## Architecture

```
Browser mic → [capture] → WebSocket → [STT adapter] → [extractor (LLM)] → [validator] → WebSocket → [renderer]
   client                                         server                                              client
```

- **Capture (client):** `getUserMedia` + `AudioWorklet`, chunked (about 1–3 s), streamed to the server. Lives in a hook/worklet, outside React's render cycle. Always stop tracks on unmount.
- **Server (Node):** WebSocket gateway, per-session pipeline, provider adapters, validation, entitlement checks.
- **Renderer (client):** pure React components, one per visual type, driven only by validated `Visual` objects.

### Contracts

- Server → client events: `visual.upsert`, `visual.retract`, `session.status`. Every event carries a monotonically increasing `seq` so clients can detect gaps and resume after reconnect.
- Visuals are keyed by `id`; `upsert` is idempotent. The extractor receives recent transcript plus the current visuals so it can *update* a graph instead of duplicating it.
- STT and LLM providers sit behind interfaces so they can be swapped and faked in tests:

```ts
interface SpeechToText {
  stream(audio: AsyncIterable<AudioChunk>, signal: AbortSignal): AsyncIterable<TranscriptSegment>;
}
interface VisualExtractor {
  extract(ctx: ExtractionContext, signal: AbortSignal): Promise<ExtractionResult>;
}
```

## Repo layout

npm workspaces: `client/`, `server/`, `shared/`.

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
- Named exports only. ESM throughout. Small modules with one responsibility.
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

- Raw audio is processed in memory and not persisted. Transcripts are ephemeral. If history is persisted, store validated `Visual` JSON only.
- The recording-policy acknowledgment is checked server-side at session start.
- TLS everywhere. Validate all inbound WebSocket messages with the same schema layer as everything else.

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

- Before declaring a task done, run `npm run typecheck && npm run lint && npm test`.
- Small, focused commits (conventional commit style). Don't mix refactors with behavior changes.
- Don't add a dependency without saying why; prefer platform APIs and check client bundle impact.
- Ask before: reordering pipeline stages, swapping a provider, adding persistence, or changing the event protocol.
- Never: commit secrets, log transcript or audio content, render unvalidated LLM output, use `any`, or use `dangerouslySetInnerHTML` outside the KaTeX wrapper.

## Commands

<!-- Update to match package.json once scaffolded -->
```
npm run dev         # client + server
npm run typecheck
npm run lint
npm test
npm run eval        # real-model accuracy evals (not in CI by default)
```

## Branch scope: `feature/detection-agent`

This branch is owned by one person and covers only the **detection module** (finds keywords and phrasing that signal a visual should be shown: formula, graph, table, flowchart, timeline).

- Touch only `src/detection/` (code, tests, and any detection-specific fixtures inside it), plus `package.json` and `package-lock.json` when a dependency is genuinely needed.
- Do not edit `src/highlights/`, `src/visuals/`, `src/App.tsx`, `tsconfig.json`, `vite.config.ts`, or the shared fixtures. If integration needs a change there, flag it for the owner of that area instead of making it.
- Expose a small public surface through `src/detection/index.ts` (named exports only) so other branches can integrate later without reaching into internals.
- Latest detection status report (session module): see `docs/detection-status.md`.
