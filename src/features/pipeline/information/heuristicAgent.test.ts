import { describe, expect, it } from "vitest";
import cases from "../../../../fixtures/information/cases.json";
import { createHeuristicInformationAgent } from "./heuristicAgent";
import type { InformationContext } from "./types";
import type { Subject } from "../templates/schema";

interface Case {
  name: string;
  text: string;
  subjectHint?: string;
  expect: { templateId: string; mode: string } | null;
}

function ctx(text: string, extra: Partial<InformationContext> = {}): InformationContext {
  return {
    segments: [{ text, startMs: 1000, endMs: 4000 }],
    currentVisuals: [],
    nowMs: 5000,
    ...extra,
  };
}

const live = () => new AbortController().signal;

describe("heuristic Information Agent fixtures", () => {
  const agent = createHeuristicInformationAgent();

  for (const c of cases as Case[]) {
    it(c.name, async () => {
      const extra = c.subjectHint ? { subjectHint: c.subjectHint as Subject } : {};
      const result = await agent.classify(ctx(c.text, extra), live());
      if (c.expect === null) {
        expect(result.ok).toBe(false);
        return;
      }
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.value.templateId).toBe(c.expect.templateId);
      expect(result.value.mode).toBe(c.expect.mode);
      expect(result.value.source).toBe("heuristic");
    });
  }
});

describe("heuristic Information Agent behavior", () => {
  const agent = createHeuristicInformationAgent();

  it("updates a recent dynamic visual of the same template instead of duplicating it", async () => {
    const result = await agent.classify(
      ctx("then demand shifts left again and the equilibrium quantity falls", {
        currentVisuals: [
          { id: "v-econ", templateId: "econ.graph", mode: "dynamic", title: "Coffee market", updatedAtMs: 2000 },
        ],
      }),
      live(),
    );
    expect(result.ok && result.value.target).toEqual({ action: "update", visualId: "v-econ" });
    expect(result.ok && result.value.title).toBe("Coffee market");
  });

  it("creates a new visual when the matching one is stale", async () => {
    const result = await agent.classify(
      ctx("then demand shifts left again", {
        nowMs: 10 * 60_000,
        currentVisuals: [
          { id: "v-econ", templateId: "econ.graph", mode: "dynamic", title: "Coffee market", updatedAtMs: 0 },
        ],
      }),
      live(),
    );
    expect(result.ok && result.value.target).toEqual({ action: "create" });
  });

  it("never updates a static visual", async () => {
    const result = await agent.classify(
      ctx("the area of a circle equals pi r squared", {
        currentVisuals: [
          { id: "v-f", templateId: "math.formula", mode: "static", title: "Pythagoras", updatedAtMs: 4000 },
        ],
      }),
      live(),
    );
    expect(result.ok && result.value.target).toEqual({ action: "create" });
  });

  it("uses the transcript window for sourceSpan", async () => {
    const result = await agent.classify(
      {
        segments: [
          { text: "in 1914 war broke out", startMs: 100, endMs: 900 },
          { text: "and in 1918 the armistice was signed", startMs: 1000, endMs: 2500 },
        ],
        currentVisuals: [],
        nowMs: 3000,
      },
      live(),
    );
    expect(result.ok && result.value.sourceSpan).toEqual({ startMs: 100, endMs: 2500 });
  });

  it("returns aborted when the session has ended", async () => {
    const controller = new AbortController();
    controller.abort();
    const result = await agent.classify(ctx("supply and demand"), controller.signal);
    expect(result).toEqual({ ok: false, error: { kind: "aborted" } });
  });
});
