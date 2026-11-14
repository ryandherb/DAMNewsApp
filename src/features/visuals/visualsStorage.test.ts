import { beforeEach, describe, expect, it } from "vitest";
import { sampleVisuals } from "./sampleVisuals";
import { emptyVisuals, visualsReducer } from "./visualsState";
import { loadClassVisuals, saveClassVisuals } from "./visualsStorage";

beforeEach(() => localStorage.clear());

describe("class visuals storage", () => {
  it("round-trips figures and favorites, starting back on the newest figure", () => {
    let state = sampleVisuals.reduce((s, visual) => visualsReducer(s, { type: "upsert", visual }), emptyVisuals);
    state = visualsReducer(state, { type: "toggle-pin", id: "sample-equation" });
    state = visualsReducer(state, { type: "select", id: "sample-graph" });
    saveClassVisuals("c1", state);

    const loaded = loadClassVisuals("c1");
    expect(loaded.order).toEqual(state.order);
    expect(loaded.pinned).toEqual(["sample-equation"]);
    expect(loaded.selectedId).toBeNull();
    // Compared as JSON: storage turns the parabola's -0 into 0, which is the same point.
    expect(JSON.stringify(loaded.byId["sample-graph"])).toBe(JSON.stringify(state.byId["sample-graph"]));
  });

  it("drops malformed stored data instead of rendering it", () => {
    localStorage.setItem("class-visuals:c1", JSON.stringify({ visuals: [{ id: "x", kind: "graph", sketch: { type: "evil" } }], pinned: [] }));
    expect(loadClassVisuals("c1")).toEqual(emptyVisuals);
    localStorage.setItem("class-visuals:c2", "{not json");
    expect(loadClassVisuals("c2")).toEqual(emptyVisuals);
  });

  it("keeps classes apart", () => {
    const state = visualsReducer(emptyVisuals, { type: "upsert", visual: sampleVisuals[0]! });
    saveClassVisuals("a", state);
    expect(loadClassVisuals("b")).toEqual(emptyVisuals);
  });
});
