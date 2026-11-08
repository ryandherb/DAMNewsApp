import type { PhraseSpan } from "../types";

// Finds vocabulary terms from how lecturers introduce them ("is called X",
// "we call this X", "X is defined as"). It keys on phrasing, not subject
// vocabulary, so it works in any field.

const MAX_TERM_WORDS = 4;

const DETERMINERS = new Set(["the", "a", "an"]);

// Words that end a noun phrase. "of" is deliberately absent ("rate of change").
const STOP_WORDS = new Set([
  ...DETERMINERS,
  "this", "that", "these", "those", "it", "its", "they", "them", "we", "you", "i",
  "he", "she", "who", "whom", "whose", "which", "what", "when", "where", "while",
  "because", "since", "so", "but", "and", "or", "nor", "if", "then", "than", "as",
  "is", "are", "was", "were", "be", "been", "being", "am", "do", "does", "did", "has",
  "have", "had", "will", "would", "can", "could", "should", "may", "might", "not",
  "no", "to", "for", "with", "in", "on", "at", "by", "from", "into", "about", "over",
  "under", "just", "also", "really", "very", "here", "there", "now",
]);

// A phrase made only of these says nothing ("this term refers to ...").
const GENERIC_WORDS = new Set([
  "term", "word", "phrase", "concept", "idea", "thing", "one", "answer", "result",
]);

interface Word {
  text: string;
  start: number;
  end: number;
  boundary: boolean;
}

const WORD = /[A-Za-z][A-Za-z0-9'’-]*|[.,;:!?]/g;

function wordsOf(text: string): Word[] {
  return Array.from(text.matchAll(WORD), (m) => ({
    text: m[0].toLowerCase(),
    start: m.index,
    end: m.index + m[0].length,
    boundary: /^[.,;:!?]$/.test(m[0]),
  }));
}

function endsNounPhrase(word: Word): boolean {
  return word.boundary || STOP_WORDS.has(word.text);
}

function toSpan(words: readonly Word[]): PhraseSpan | null {
  const first = words[0];
  const last = words[words.length - 1];
  if (!first || !last || words.every((w) => GENERIC_WORDS.has(w.text))) return null;
  return { kind: "term", start: first.start, end: last.end, source: "local" };
}

// Noun phrase starting at word `from`, skipping leading determiners.
function phraseAfter(words: readonly Word[], from: number) {
  let i = from;
  while (words[i] && DETERMINERS.has(words[i]?.text ?? "")) i++;
  const taken: Word[] = [];
  while (taken.length < MAX_TERM_WORDS) {
    const word = words[i];
    if (!word || endsNounPhrase(word)) break;
    taken.push(word);
    i++;
  }
  return { span: toSpan(taken), next: i };
}

// Noun phrase ending just before word `before`, walking backward.
function phraseBefore(words: readonly Word[], before: number): PhraseSpan | null {
  const taken: Word[] = [];
  for (let i = before - 1; i >= 0 && taken.length < MAX_TERM_WORDS; i--) {
    const word = words[i];
    if (!word || endsNounPhrase(word)) break;
    taken.unshift(word);
  }
  return toSpan(taken);
}

interface ForwardCue {
  pattern: RegExp;
  /** Words that must follow the phrase for the cue to apply ("define X as"). */
  then?: readonly string[];
}

const FORWARD_CUES: readonly ForwardCue[] = [
  { pattern: /\b(?:is|are|was|were|be|so|also)\s+called\s+/gi },
  { pattern: /\bwhat\s+(?:we|you|they)\s+call\s+/gi },
  { pattern: /\b(?:we|you|they)\s+(?:call|term)\s+(?:this|that|it|these|those|them)\s+/gi },
  { pattern: /\bknown\s+as\s+/gi },
  { pattern: /\breferred\s+to\s+as\s+/gi },
  { pattern: /\bso-called\s+/gi },
  { pattern: /\b(?:use|using|introduce|introducing|learn|learning)\s+the\s+(?:term|word)\s+/gi },
  { pattern: /\bthe\s+concept\s+of\s+/gi },
  { pattern: /\bthe\s+key\s+(?:idea|concept|term|word)\s+is\s+/gi },
  { pattern: /\bdefine\s+/gi, then: ["as"] },
  { pattern: /\bby\s+/gi, then: ["we", "mean"] },
];

const BACKWARD_CUE = /\b(?:is\s+defined\s+as|refers\s+to|means)\b/gi;

function followedBy(words: readonly Word[], from: number, expected: readonly string[]) {
  return expected.every((w, k) => words[from + k]?.text === w);
}

function firstWordAtOrAfter(words: readonly Word[], offset: number): number {
  const index = words.findIndex((w) => w.start >= offset);
  return index === -1 ? words.length : index;
}

export function tagTerms(text: string): PhraseSpan[] {
  const words = wordsOf(text);
  const spans: PhraseSpan[] = [];

  for (const { pattern, then } of FORWARD_CUES) {
    for (const match of text.matchAll(pattern)) {
      const { span, next } = phraseAfter(words, firstWordAtOrAfter(words, match.index + match[0].length));
      if (span && (!then || followedBy(words, next, then))) spans.push(span);
    }
  }

  for (const match of text.matchAll(BACKWARD_CUE)) {
    const span = phraseBefore(words, firstWordAtOrAfter(words, match.index));
    if (span) spans.push(span);
  }

  return spans;
}
