# Detection audit (read-only, 2026-11-10)

Token counts are estimates at about 4 chars/token (no tokenizer run). Calls/min are estimates, not measurements.

## 1. Data flow
Chunk in, `DetectionSignal` out. **No file in this module emits "template JSON"**; the output stops at `{subject, visualType, modeHint, keywords, confidence}`.
- `contracts.ts`: zod-validates the `TranscriptChunk`.
- `session.ts`: rolling window of the last 4 final chunks, 8 s cooldown, Jaccard dedupe (0.8).
- `prefilter.ts`: 8 regex rules over the window, then over the newest chunk. No match means no call.
- `agent.ts`: gates (dynamic cue, cooldown, duplicate), builds the input with up to 3 prior signals from the last 60 s, and races the call against a 10 s timeout.
- `anthropicClassifier.ts` (eval path) or `llmClassifier.ts` (demo path): LLM call, then schema and semantic validation.
- `agent.ts`: confidence >= 0.6, keyword grounding, `detectionSignalSchema`, `session.admit`, then `onSignal`.

## 2. LLM use per stage
Only the classifier calls an LLM; everything else is regex or pure code. Model is `claude-haiku-5-5` (`DETECTION_MODEL`).

| Path | Used by | Input / call | Output / call |
|---|---|---|---|
| `anthropicClassifier` (forced tool call) | `npm run eval` | about 2.8k tokens (system 2.45k, tool schema 0.15k, user msg + 4-sentence window 0.2k) | about 60-80 (tool JSON) |
| `llmClassifier` (json_schema, effort low) | CLI and web demos | about 0.8k tokens | about 60-80 |

- **Calls per minute:** a lecture produces about 12 chunks/min. The prefilter is broad ("plus", "times", "period", "limit", "shifts"), and the 8 s cooldown caps non-dynamic calls at about 7/min. The eval suite averages 0.87 calls per case. I estimate 3-7 calls/min in a real lecture, which is about 8-20k input and 0.3-0.5k output tokens/min on the eval path.
- **Two classifiers have diverged.** The eval path and the demo path use different prompts, output mechanisms and prefilter-reason handling, so the eval does not measure what the demo ships. This is the largest structural issue.

## 3. Prompt sizes
- `prompts/classifier.md`: 5,051 chars (about 1.3k tokens, 836 words).
- Few-shot block (`examples.json` rendered, 10 examples): 4,758 chars (about 1.2k tokens). The file is 4,545 chars.
- Eval-path system prompt total: 9,809 chars (about 2.45k tokens). Tool schema: 593 chars (about 150 tokens).
- `prompts/classify.v1.md` (demo path, no few-shot): 2,183 chars (about 550 tokens).
- **No prompt caching is used (no `cache_control`).** About 90% of the eval-path input tokens are identical on every call.

## 4. Agentic behavior
- **Tool loops: none.** `report_classification` is a forced single tool call used as JSON mode, so it isn't a loop. The model has no real tools. Keep it.
- **Multi-step reasoning: none.** Thinking is disabled.
- **Retries:** up to 2 retries with jittered backoff on transient errors. This is more than the MVP needs. The per-attempt timeout is 5 s and the agent's overall timeout is 10 s, so the third attempt is effectively unreachable. One retry is enough.
- **Coalescing:** at most one call in flight plus one pending rerun. Needed.
- **Dynamic bypass:** a regex lets "shift it" skip the cooldown. Cheap and useful, so keep it.
- **Not needed for the MVP:** nothing in the code is a true agent. Semantic checks and keyword grounding are deterministic code and should stay.

## 5. Accuracy today
- **Fixtures:** `cases.json` (57 cases) and `holdout.json` (30 cases), scored by `npm run eval` with `--set all`.
- **Labels:** the labeling rules are in `__fixtures__/LABELING.md`. 3 cases are flagged ambiguous and excluded from subject and type accuracy.
- **Live LLM score: none recorded.** `.eval-cache/` is empty and no doc reports a live run. The LLM has never been scored here.

| Classifier | Set | Precision | Recall | Subject acc | Type acc |
|---|---|---|---|---|---|
| rules (baseline) | cases | 94.3% | 80.5% | 100% | 93.3% |
| rules (baseline) | holdout | 60.0% | 47.4% | 75.0% | 100% |
| mock oracle (pipeline ceiling) | cases / holdout | 100% / 100% | 100% / 84.2% | n/a | n/a |

- Rules fall from 80.5% to 47.4% recall on the holdout, so the first set is over-fit. Holdout formula recall is 0/7.
- The oracle's 84.2% holdout recall means the gating stages (prefilter, window, cooldown) lose about 16% of positives even with a perfect classifier. Mode accuracy is scored but only on true positives. There is no latency or token measurement in the eval.

## 6. Top 3 changes (savings are estimates)
1. **Add prompt caching** (`cache_control` on the system prompt and tool). Cached input is billed at about 10%, so input cost drops by about 80-85% on the eval path. First-token latency should also fall (about 100-300 ms, unverified). The prefix must meet the model's minimum cacheable length, so check that first.
2. **Unify on one classifier and trim the prompt.** Use json_schema output (drops the 150-token tool schema), cut the few-shot block from 10 examples to 4-5, and dedupe field rules that are stated twice. This takes about 2.8k to about 1.2k input tokens (-55%). Gate it on holdout recall not dropping, and run `--classifier=live` first to get a baseline.
3. **Cut the output and the calls.**
   - Drop `keywords` from the LLM output. The agent already falls back to prefilter matches, which saves about 20-30 output tokens, roughly 30-40% of decode time.
   - Narrow weak prefilter rules ("plus", "times", "period", "limit"), or pass only the newest 2 sentences. That should remove about 20-40% of calls, but it risks recall, so verify on the holdout.
