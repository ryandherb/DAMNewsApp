import { describe, expect, it } from "vitest";
import {
  emptyVisuals,
  selectCurrent,
  selectHistory,
  selectPinned,
  visualsReducer,
  type PrototypeVisual,
  type VisualsAction,
} from "./visualsState";

function visual(id: string, title = id): PrototypeVisual {
  return { id, kind: "graph", title, description: `desc ${id}`, confidence: 0.9 };
}

function run(...actions: VisualsAction[]) {
  return actions.reduce(visualsReducer, emptyVisuals);
}

describe("visualsReducer", () => {
  it("follows the newest visual by default", () => {
    const state = run({ type: "upsert", visual: visual("a") }, { type: "upsert", visual: visual("b") });
    expect(selectCurrent(state)?.id).toBe("b");
  });

  it("upsert with a known id updates in place without duplicating history", () => {
    const state = run(
      { type: "upsert", visual: visual("a", "old") },
      { type: "upsert", visual: visual("b") },
      { type: "upsert", visual: visual("a", "new") },
    );
    expect(selectHistory(state).map((v) => v.id)).toEqual(["a", "b"]);
    expect(state.byId["a"]?.title).toBe("new");
  });

  it("keeps the user's selection when a new visual arrives", () => {
    const state = run(
      { type: "upsert", visual: visual("a") },
      { type: "upsert", visual: visual("b") },
      { type: "select", id: "a" },
      { type: "upsert", visual: visual("c") },
    );
    expect(selectCurrent(state)?.id).toBe("a");
  });

  it("stepping onto the newest visual resumes following", () => {
    const state = run(
      { type: "upsert", visual: visual("a") },
      { type: "upsert", visual: visual("b") },
      { type: "step", delta: -1 },
      { type: "step", delta: 1 },
    );
    expect(state.selectedId).toBeNull();
  });

  it("ignores steps past either end", () => {
    const state = run({ type: "upsert", visual: visual("a") }, { type: "step", delta: -1 });
    expect(selectCurrent(state)?.id).toBe("a");
  });

  it("toggles pins and derives the pinned list", () => {
    const pinned = run(
      { type: "upsert", visual: visual("a") },
      { type: "toggle-pin", id: "a" },
    );
    expect(selectPinned(pinned).map((v) => v.id)).toEqual(["a"]);
    expect(selectPinned(visualsReducer(pinned, { type: "toggle-pin", id: "a" }))).toEqual([]);
  });

  it("retract removes the visual from history, pins and selection", () => {
    const state = run(
      { type: "upsert", visual: visual("a") },
      { type: "upsert", visual: visual("b") },
      { type: "toggle-pin", id: "a" },
      { type: "select", id: "a" },
      { type: "retract", id: "a" },
    );
    expect(selectHistory(state).map((v) => v.id)).toEqual(["b"]);
    expect(state.pinned).toEqual([]);
    expect(state.selectedId).toBeNull();
  });
});
