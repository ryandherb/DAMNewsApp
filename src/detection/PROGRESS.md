# Detection module: progress and handoff (2026-11-10)

Branch: `feature/detection-agent`. Scope: `src/detection/` only (see "Branch scope" in `/CLAUDE.md`).

## What the module does

It takes finalized transcript chunks and emits a `DetectionSignal` when a visual probably belongs on
screen now: `{ subject, visualType, modeHint, keywords, confidence }`. The visual types are formula,
graph, table, flowchart and timeline. It does **not** build the visual itself. That is downstream
(the extractor/renderer).

```
TranscriptChunk → contracts (zod) → session (window, cooldown, dedupe) → prefilter (regex)
               → agent (gates, timeout) → classifier (rules | LLM) → validate + ground keywords → onSignal
```

## What's built

| Piece | File(s) | Notes |
|---|---|---|
| Contracts | `contracts.ts` | zod schemas for `TranscriptChunk` and `DetectionSignal`. Types come from `z.infer`. |
| Session | `session.ts` | Rolling window of the last 4 final chunks, 8 s cooldown on lecture time, Jaccard dedupe at 0.8, 30 min idle TTL. |
| Prefilter | `prefilter.ts` | 8 regex rules. No match means no classifier call. |
| Classifier interface | `classifier.ts` | `Classifier` returns typed results (`ok` / `error`) and never throws. |
| Rules classifier | `rulesClassifier.ts` | Offline baseline. This is the default everywhere. |
| LLM classifier | `llmClassifier.ts`, `prompts/classify.v1.md` | **Gemini** over plain `fetch` (no SDK). Uses JSON schema output, 1 retry, and fails closed. Default model is `gemini-3.5-flash-lite`. |
| Env wiring | `classifierFromEnv.ts` | Picks the LLM when `GEMINI_API_KEY` is set and falls back to rules otherwise. |
| Agent | `agent.ts` | Dynamic-cue bypass, cooldown and duplicate gates, a 10 s timeout, confidence ≥ 0.6, keyword grounding, and a per-stage trace. |
| Mock classifier | `mockClassifier.ts` | Oracle used to measure the pipeline's ceiling. |
| Eval harness | `eval/` | `npm run eval`. Supports `--classifier=mock\|rules\|live`, `--set cases\|holdout\|all`, `--trace <id>`, `--sweep` and `--no-cache`. Live responses are cached in `.eval-cache/` (gitignored). |
| Fixtures | `__fixtures__/cases.json` (57), `holdout.json` (30), `LABELING.md` | The holdout set is new and uncommitted until this commit. |
| Demos | `demo/` | `npm run demo:detection` (CLI) and `npm run demo:detection:web`. |
| Browser wiring | `client/`, `devPlugin.ts`, `apiBase.ts` | `useDetection` hook and `DetectionText`/`Legend`/`Signals` components. The Vite dev plugin serves the classifier during `npm run dev` so the API key stays server-side. |
| Public surface | `index.ts` | Named exports only. Server-only LLM code is deliberately not exported, so it can't leak into the client bundle. |

The last round of work (included in this commit) did four things:
- Moved the LLM classifier from Anthropic to Gemini. `@anthropic-ai/sdk` was removed from `package.json`.
- Added the holdout set, the eval cache and the threshold sweep.
- Added the browser client and dev plugin.
- Expanded the agent and eval tests.

## Where we are

`npm run typecheck && npm test` is green: 25 files, 321 tests.

Offline eval (`npm run eval -- --classifier=rules --set=all`):

| Classifier | Set | Precision | Recall | Subject acc | Type acc |
|---|---|---|---|---|---|
| rules | cases | 94.3% | 80.5% | 100% | 93.3% |
| rules | holdout | 60.0% | 47.4% | 75.0% | 100% |
| mock oracle | cases / holdout | 100% / 100% | 100% / 84.2% | n/a | n/a |

What these numbers mean:
- **The rules classifier is over-fit to `cases.json`.** Holdout formula recall is 0/7, and timeline recall is 1/4. Most holdout misses are `below-threshold`: rules give 0.45 and the agent needs 0.6.
- **The gating stages lose about 16% of holdout positives** even with a perfect classifier (oracle recall is 84.2%).
- **The live LLM classifier has never been scored.** There is no recorded `--classifier=live` run yet.

## Next steps (suggested order)

1. **Get a live baseline.** Copy `.env.example` to `src/detection/.env`, add a `GEMINI_API_KEY`, then run
   `npm run eval -- --classifier=live --set=all`. Record the numbers here.
2. Run `--sweep` on both sets to choose the confidence threshold. Don't tune it on `cases` alone.
3. Find out where the oracle loses holdout recall. Use `--trace <caseId>` on its misses, which end at
   prefilter/window/cooldown.
4. Trim prompt and output cost. The ideas are in `DETECTION_AUDIT.md` §6: drop `keywords` from the LLM output, narrow the weak prefilter rules ("plus", "times", "period", "limit"), and look at prompt caching. Gate each change on holdout recall not dropping.
5. Add latency and token reporting to the eval. `onUsage` already records both per call.

## Gotchas

- **`DETECTION_AUDIT.md` is partly stale.** It describes an `anthropicClassifier.ts` eval path and `claude-haiku-5-5`. Both are gone: the eval and the demos now share the single Gemini `llmClassifier`, which fixes the audit's "two classifiers diverged" issue. Its accuracy numbers and cost-reduction ideas are still valid.
- **Never commit `src/detection/.env`.** It is gitignored by `src/detection/.gitignore`.
- **Files outside our scope are also in this commit:** `src/App.tsx` (detection toggle wired into the transcript view), `vite.config.ts` (dev plugin), `CLAUDE.md` (lint step removed) and `.vscode/launch.json`. Tell the owners of those areas before merging to `main`.
- `docs/detection-status.md` and `docs/detection-handoff.md` are older notes, from when we built the session module. They are kept for history.
