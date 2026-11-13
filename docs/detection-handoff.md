# Detection module handoff

The detection module listens to finalized transcript chunks and emits `DetectionSignal`s: "a visual
of this kind probably belongs on screen now". It is the first stage for the Information Agent.

> **The contract is provisional.** `