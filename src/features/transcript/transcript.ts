export interface Segment {
  id: string;
  text: string;
  startedAt: number;
}

export interface RecognizedResult {
  index: number;
  text: string;
  isFinal: boolean;
}

export interface Transcript {
  segments: Segment[];
  interim: string;
  interimStartedAt: number | null;
}

export const emptyTranscript: Transcript = {
  segments: [],
  interim: "",
  interimStartedAt: null,
};

// Result indexes restart at 0 each recognition session, so ids combine both.
export function applyResults(
  transcript: Transcript,
  session: number,
  results: RecognizedResult[],
  now: number,
): Transcript {
  const segments = [...transcript.segments];
  let startedAt = transcript.interimStartedAt ?? now;
  const interimParts: string[] = [];

  for (const result of results) {
    const text = result.text.trim();
    if (!text) continue;
    if (!result.isFinal) {
      interimParts.push(text);
      continue;
    }
    const segment = { id: `${session}-${result.index}`, text, startedAt };
    const existing = segments.findIndex((s) => s.id === segment.id);
    if (existing === -1) {
      segments.push(segment);
    } else {
      segments[existing] = { ...segment, startedAt: segments[existing].startedAt };
    }
    startedAt = now;
  }

  const interim = interimParts.join(" ");
  return { segments, interim, interimStartedAt: interim ? startedAt : null };
}

// A session can end before its in-progress words are finalized. Keep them
// rather than dropping part of the lecture.
export function finishSession(
  transcript: Transcript,
  session: number,
  now: number,
): Transcript {
  if (!transcript.interim) return transcript;
  return {
    segments: [
      ...transcript.segments,
      {
        id: `${session}-end`,
        text: transcript.interim,
        startedAt: transcript.interimStartedAt ?? now,
      },
    ],
    interim: "",
    interimStartedAt: null,
  };
}
