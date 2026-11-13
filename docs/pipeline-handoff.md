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

Points to settle with the Detection owner:

- **Subjects.** Detection's subjects are `math | econ | history | other`, and the templates cover `math | econ | history`.
- **Visual types.** Detection's visual types are `formula | graph | timeline | none`, which map to `math.formula`, `math.graph`/`econ.graph` and `history.timeline`. Detection's `PROGRESS.md` also mentions `table` and `flowchart`, but there are no templates for those yet.
- **Provisional contract.** Detection's contract is marked provisional. `DetectionTrigger` in `information/fromDetection.ts` is a `Pick` of the real `DetectionSignal`, so a renamed field fails to compile. The example signals are also checked against `detectionSignalSchema`.
- **End to end.** The end-to-end test in `handoff.test.ts` runs a spoken econ explanation through the real Detection Agent (rules classifier) into the Information Agent, offline.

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

When `target.action` is `"update"`, return the **whole** updated payload (for example, every timeline event so far, not just the new one), keyed to `target.visualId`.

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
  - Econ shifts must name real curves.
  - Timeline events must have no duplicates.

It also sorts timeline events. Never send an unvalidated payload.

**Known gap (TEC-20):** the Front End still renders `PrototypeVisual` (`src/features/visuals/visualsState.ts`), not `FilledTemplate`. Someone needs to write the `FilledTemplate` → `Visual` mapping and the renderers for graph and timeline payloads. Formulas already render through `KatexEquation`.

## Running it

- **Offline:** `createHeuristicInformationAgent()`. No key, deterministic, and what the tests use.
- **With Claude:** `createModelInformationAgent({ model: createAnthropicInformationModel(), fallback: createHeuristicInformationAgent() })`.
  - Import `createAnthropicInformationModel` from `information/anthropicModel` in **server code only**. It needs `ANTHROPIC_API_KEY` in the environment, never in the client bundle.
  - It falls back to the heuristic after 1.2 s.
