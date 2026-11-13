`src/detection/session.ts` is added with `createSession(options)` and `session.test.ts`. `tsc --noEmit` is clean and the 17 new tests pass. I only ran the new test file this time, not the full suite.

**API**
- `addChunk(chunk)` adds a finalized chunk to the window. Non-final chunks and blank text never enter it.
- `getWindow()` returns `{ windowText, startMs, endMs }`, or `null` while the window is empty. I used `null` rather than a fake empty window. It spans the first kept sentence's start to the last one's end.
- `check(signal)` returns `{ emit: true }` or `{ emit: false, reason: "cooldown" | "duplicate" }` without changing state. `admit(signal)` does the same check and records the signal as the last one only if it's emitted.
- The window size defaults to 4. `cooldownMs` defaults to 8000, and `dedupeThreshold` defaults to 0.8.

**Behaviour**
- **Cooldown:** a signal is suppressed if its `endMs` is less than 8 s after the last emitted signal's `endMs`. It uses lecture time only, so wall-clock time doesn't matter. Suppressed signals don't restart the cooldown.
- **Dynamic bypass:** a dynamic signal skips the cooldown. It is still deduped, so a dynamic signal that repeats the last window is dropped. Once admitted, it restarts the cooldown.
- **Dedupe:** I measure overlap as the Jaccard similarity of lowercase word sets (`tokenOverlap`, exported). A match is a duplicate only if it is above 0.8, so exactly 0.8 passes. I chose Jaccard over a looser "contained in" measure because it errs toward emitting, which fits the prefilter's recall bias. It's easy to swap.

**Things to check**
- **Clock:** you asked for an injectable clock but cooldown uses chunk timestamps, so the clock only drives the session TTL. That follows the CLAUDE.md rule that sessions expire. `isExpired()` is true after `ttlMs` of idle time, 30 minutes by default. Any chunk or `admit` call resets the idle timer. Drop the TTL if you didn't want it.
- **Sentences:** I treat each finalized chunk as one "sentence" and don't split on punctuation, so the window timestamps stay exact. If the STT sends multi-sentence chunks, tell me and I'll add splitting.
- **`index.ts`:** `src/detection/index.ts` still doesn't exist. I didn't create it because you didn't ask for it.

Nothing is committed.
