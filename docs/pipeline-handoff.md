# Pipeline hand-off: what each agent sends to the next

This page is for whoever builds the Detection Agent, the Generation Agent, or the code that wires them together. It shows exactly what each stage outputs, with a worked example for every template.

```
Detection Agent ──DetectionSignal──▶ informationContextFromDetection ──InformationContext──▶ Information Agent
                                     (+ currentVisuals, nowMs from the session)
Information Agent ──InformationDecision──▶ Generation Agent ──FilledTemplate──▶ validateTemplatePayload ──▶ Front End
```

**The worked examples are in [`fixtures/pipeline/handoff-examples.json`](../fixtures/pipeline/handoff-examples.json).** There's one per template: quadratic formula, parabola, demand shift, and a World War I timeline update. Each example holds what Detection emits, what the Information Agent decides, and what Generation must return. [`src/features/pipeline/handoff.test.ts`](../src/features/pipeline/handoff.test.ts) runs all four through the real code, so they can't drift from the contracts.

## 1. Detection → Information

The Detection Agent (`src/detection/`, contract in `src/detection/contracts.ts`) emits a `DetectionSignal`. Turn it into the Information Agent's input with one call:

```ts
import { informationContextFromDetection, createHeuristicInformationAgent } from "src/features/pipeline/information";

const ctx = informationContextFromDetection(signal, currentVisuals, nowMs);
const result = await informationAgent.classify(ctx, session.signal);
```

How each field maps:

| `DetectionSignal` field | Where it goes |
|---|---|
| `windowText`, `startMs`, `endMs` | One transcript segment in `ctx.segments` |
| `subject` | `ctx.subjectHint` when it's `math`, `econ` or `history`. Detection's `other` is dropped, not guessed. |
| `visualType`, `modeHint`, `keywords`, `confidence` | Not passed on. The Information Agent decides template and static/dynamic itself, from the same text. |
| `followsSignalId` | Not passed on. Updates are matched by **visual** id via `currentVisuals` (see below), not by signal id. |

Two inputs don't come from Detection. The session orchestrator supplies them:

- **`currentVisuals`**: what the Front End is showing (`id`, `templateId`, `mode`, `title`, `updatedAtMs`). This is how a "then in 1917…" trigger updates the existing timeline instead of starting a new one.
- **`nowMs`**: the session clock, in the same units as the signal's timestamps.

### Decisions (settled 2026-11-13)

These were open questions between Detection and Information. Each is now decided; change one only with a PR that updates this list.

1. **Detection decides *when*; Information decides *what*.** Detection's `visualType` and `modeHint` stay useful inside Detection (its eval scores them), but the Information Agent doesn't read them. It sees the same text plus what's on screen, which Detection doesn't, so it makes the better template and static/dynamic call. One decider per question also means one place to debug.
2. **Detection's subject is a hint, nothing more.** `math`, `econ` and `history` become `subjectHint`, which nudges the score toward that subject's templates. `other` is dropped.
3. **No templates for `other`, tables or flowcharts yet.** Those signals produce no visual (the Information Agent returns `no-template`), which follows the "emit nothing rather than guess" rule. A new template goes through the steps in "Adding a template" below.
4. **Updates follow the screen, not the signal chain.** Whether a trigger updates an existing visual is decided from `currentVisuals` (same template, dynamic, updated in the last 3 minutes). `followsSignalId` isn't used, because a signal can be rejected later in the pipeline and then has no visual to update.
5. **Both confidence cut-offs stay, because they measure different things.** Detection's 0.6 is "a visual belongs here now"; Information's 0.5 is "this is the right template". A trigger has to pass both.
6. **The contract is locked on the four fields Information reads.** `windowText`, `startMs`, `endMs` and `subject` (see `DetectionTrigger`, a `Pick` of `DetectionSignal`) don't change without updating this guide. Everything else in `DetectionSignal` is Detection's to change. The worked examples are also checked against `detectionSignalSchema`.

**End to end:** a test in `handoff.test.ts` runs a spoken econ explanation through the real Detection Agent (rules classifier) into the Information Agent, offline.

## 2. Information → Generation

`classify` returns `Result<InformationDecision, InformationError>`. It never throws.

```ts
{
  subject: "history",
  templateId: "history.timeline",     // which template to fill
  mode: "dynamic",                    // static: draw once; dynamic: expect updates
  target: { action: "update", visualId: "vis-ww1" },   // or { action: "create" }
  title: "World War I",
  confidence: 0.87,
  sourceSpan: { startMs: 900000, endMs: 904000 },
  source: "model"                      // or "heuristic" (offline fallback)
}
```

On `ok: false`, show nothing for this trigger. The error kinds are:

- `no-template`
- `low-confidence`
- `invalid-output`
- `model-unavailable`
- `aborted`

The Generation Agent receives the **decision plus the same `InformationContext`**, so it has both the transcript and what is already on screen. It then fills `getTemplate(decision.templateId).payloadSchema`. The four payload shapes are in `src/features/pipeline/templates/schema.ts`, and `filledTemplate` in the examples file shows one of each.

When `target.action` is `"update"`, return the **whole** updated payload (for example, every timeline event so far, not just the new one), keyed to `target.visualId`. The session passes the visual's current validated content as `existing` (a `FilledTemplate`) so the agent can do this.

`generate` returns `Result<GenerationOutput, GenerationError>` and never throws. The error kinds, each meaning "show nothing for this trigger":

- `insufficient-content`: the transcript doesn't say enough to draw it ("look at this curve here"). The model answers this explicitly instead of guessing.
- `invalid-output`: the model's reply wasn't the expected JSON envelope, or it refused or was truncated.
- `model-unavailable`: timeout (10 s by default, `GENERATION_TIMEOUT_MS`) or API error. No fallback to demo content mid-lecture.
- `aborted`

**The model agent** (`generation/modelAgent.ts`) asks for `{"status": "ok", "payload": …}` or `{"status": "insufficient"}`. The reply schema is derived from the template's zod schema (`responseSchemaFor`), so there's no hand-written copy. The prompt is versioned in `generation/prompt.v2.ts`. The agent only checks the envelope; the payload stays `unknown` until `validateTemplatePayload` passes.

**Graph expressions** (`math.graph` curves) use a small grammar, parsed without `eval` by `templates/utils/expression.ts` (`compileExpression`): numbers, `x`, `+ - * / ^`, parentheses, implicit multiplication (`2x`, `3(x+1)`), `sin cos tan sqrt abs ln log exp`, `pi`, `e`. The graph renderer should sample curves with the same function.

## 3. Generation → Front End

Every payload goes through validation before it goes anywhere:

```ts
const checked = validateTemplatePayload(decision.templateId, payload);
if (!checked.ok) { /* one repair retry with checked.error.issues, then drop */ }
```

`validateTemplatePayload` runs both layers required by CLAUDE.md:

- **Structural:** the zod bounds.
- **Semantic:**
  - LaTeX must parse in the same KaTeX renderer the Front End uses.
  - Axes must be ordered.
  - Graph expressions must parse and have a finite value somewhere in the x-axis range.
  - Econ shifts must name real curves.
  - Timeline events must have no duplicates.

It also sorts timeline events. Never send an unvalidated payload.

**Known gap (TEC-20):** the Front End still renders `PrototypeVisual` (`src/features/visuals/visualsState.ts`), not `FilledTemplate`. Someone needs to write the `FilledTemplate` → `Visual` mapping and the renderers for graph and timeline payloads. Formulas already render through `KatexEquation`.

## Running it

- **Offline:** `createHeuristicInformationAgent()`. No key, deterministic, and what the tests use.
- **Generation with Gemini:** `createModelGenerationAgent({ label, model: createGeminiGenerationModel({ apiKey }) })`. `server/pipelineFactory.ts` does this when `GEMINI_API_KEY` is set (model from `GENERATION_MODEL`); otherwise it uses `createDemoGenerationAgent()`. Import `generation/geminiModel` from **server code only**.
- **With Claude:** `createModelInformationAgent({ model: createAnthropicInformationModel(), fallback: createHeuristicInformationAgent() })`.
  - Import `createAnthropicInformationModel` from `information/anthropicModel` in **server code only**. It needs `ANTHROPIC_API_KEY` in the environment, never in the client bundle.
  - It falls back to the heuristic after 1.2 s.

## Adding a template

1. Add the payload schema to `src/features/pipeline/templates/schema.ts` and its id to `TemplateIdSchema`.
2. Add a catalog entry in `catalog.ts`: subject, visual kind, the one-line `useWhen` the model reads, and keyword cues for the offline agent.
3. Add its semantic checks to `validate.ts`.
4. Add a version-1 row in a **new** migration under `supabase/migrations/` (generate `json_schema` with `z.toJSONSchema(schema, { io: "input" })`). `templatesMigration.test.ts` only checks the first seed file, so extend it to cover the new one.
5. Add a worked example to `fixtures/pipeline/handoff-examples.json`, and a renderer on the Front End.
