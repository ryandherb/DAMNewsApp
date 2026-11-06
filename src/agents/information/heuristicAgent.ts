import { TEMPLATES, getTemplate, type TemplateDefinition } from "../../templates/catalog";
import type { Mode } from "../../templates/schema";
import { err, ok } from "../result";
import { findUpdateCandidate, sourceSpan, windowText } from "./shared";
import {
  DEFAULT_MIN_CONFIDENCE,
  type InformationAgent,
  type InformationContext,
} from "./types";

// Offline classifier: no network, deterministic, sub-millisecond. Used as the
// fallback when the model times out, and as the baseline in tests and evals.

const MIN_SCORE = 2.5;
const SUBJECT_HINT_BONUS = 1.5;

// Cues that the visual will keep changing as the lecturer talks.
const DYNAMIC_CUES =
  /\b(shifts?|shifted|moves?|increases?|decreases?|rises?|falls?|as \w+ (?:increases|decreases|grows|gets)|what happens (?:if|when)|now (?:add|suppose|imagine)|then|next|later|afterwards)\b/i;

// Pointing language with nothing concrete to draw ("this curve here").
const BARE_DEIXIS = /^\W*(?:so\s+)?(?:look at|see|notice)?\s*(?:this|that|these|those)\s+(?:\w+\s+)?(?:here|there)\W*$/i;

export function scoreTemplates(
  text: string,
  subjectHint?: InformationContext["subjectHint"],
): { template: TemplateDefinition; score: number }[] {
  return TEMPLATES.map((template) => {
    let score = 0;
    for (const cue of template.cues) if (cue.pattern.test(text)) score += cue.weight;
    if (score > 0 && subjectHint === template.subject) score += SUBJECT_HINT_BONUS;
    return { template, score };
  }).sort((a, b) => b.score - a.score);
}

export function createHeuristicInformationAgent(
  options: { minConfidence?: number } = {},
): InformationAgent {
  const minConfidence = options.minConfidence ?? DEFAULT_MIN_CONFIDENCE;

  return {
    async classify(ctx, signal) {
      if (signal.aborted) return err({ kind: "aborted" });
      const text = windowText(ctx.segments);
      if (!text || BARE_DEIXIS.test(text)) return err({ kind: "no-template" });

      const [top, second] = scoreTemplates(text, ctx.subjectHint);
      if (!top || top.score < MIN_SCORE) return err({ kind: "no-template" });

      // Confidence grows with evidence and with the margin over the runner-up.
      const margin = top.score - (second?.score ?? 0);
      const confidence = round2(
        Math.min(0.95, 0.45 + 0.05 * top.score) * (margin >= 2 ? 1 : margin >= 1 ? 0.85 : 0.7),
      );
      if (confidence < minConfidence) return err({ kind: "low-confidence", confidence });

      const template = top.template;
      const mode = chooseMode(template.modes, template.defaultMode, text);
      const existing = findUpdateCandidate(ctx, template.id, mode);

      return ok({
        subject: template.subject,
        templateId: template.id,
        mode,
        target: existing ? { action: "update", visualId: existing.id } : { action: "create" },
        title: existing?.title ?? getTemplate(template.id).label,
        confidence,
        sourceSpan: sourceSpan(ctx.segments),
        source: "heuristic",
      });
    },
  };
}

function chooseMode(modes: readonly Mode[], defaultMode: Mode, text: string): Mode {
  if (modes.length === 1) return defaultMode;
  return DYNAMIC_CUES.test(text) ? "dynamic" : defaultMode;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
