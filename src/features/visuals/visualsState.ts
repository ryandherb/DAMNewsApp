// Prototype-only visual model. Replace with the zod-inferred `Visual` from shared/
// once the schema exists; the reducer shape (keyed by id, derived lists) stays.
export type VisualKind =
  | "graph"
  | "equation"
  | "table"
  | "flowchart"
  | "timeline"
  | "conceptMap"
  | "termCard";

/**
 * Data for a line-art drawing on the board. A visual without one shows its caption
 * only: the board never draws a generic placeholder that could contradict the text.
 */
export type Sketch =
  | {
      type: "function";
      /** Visible axis ranges, in the graph's own units. */
      x: [number, number];
      y: [number, number];
      /** Points along the curve, already sampled. */
      points: [number, number][];
      xTicks: number[];
      /** Labelled points, e.g. the vertex. */
      marks: { x: number; y: number; label: string }[];
    }
  | { type: "timeline"; events: { when: string; what: string }[] }
  | { type: "steps"; steps: string[] };

export interface PrototypeVisual {
  id: string;
  kind: VisualKind;
  title: string;
  description: string;
  confidence: number;
  /** Equation source, rendered by KatexEquation. */
  latex?: string;
  sketch?: Sketch;
}

export interface VisualsState {
  byId: Record<string, PrototypeVisual>;
  order: string[];
  pinned: string[];
  /** null means "follow the newest visual". */
  selectedId: string | null;
}

export type VisualsAction =
  | { type: "upsert"; visual: PrototypeVisual }
  | { type: "retract"; id: string }
  | { type: "select"; id: string }
  | { type: "follow-latest" }
  | { type: "step"; delta: 1 | -1 }
  | { type: "toggle-pin"; id: string }
  /** Earlier lectures' figures, loaded after the page opened. Live figures already here win. */
  | { type: "restore"; visuals: PrototypeVisual[]; pinned: string[] };

export const emptyVisuals: VisualsState = {
  byId: {},
  order: [],
  pinned: [],
  selectedId: null,
};

export function visualsReducer(state: VisualsState, action: VisualsAction): VisualsState {
  switch (action.type) {
    case "upsert": {
      const { visual } = action;
      const known = visual.id in state.byId;
      return {
        ...state,
        byId: { ...state.byId, [visual.id]: visual },
        order: known ? state.order : [...state.order, visual.id],
      };
    }
    case "retract": {
      if (!(action.id in state.byId)) return state;
      const { [action.id]: _removed, ...byId } = state.byId;
      return {
        byId,
        order: state.order.filter((id) => id !== action.id),
        pinned: state.pinned.filter((id) => id !== action.id),
        selectedId: state.selectedId === action.id ? null : state.selectedId,
      };
    }
    case "select":
      return action.id in state.byId ? { ...state, selectedId: action.id } : state;
    case "follow-latest":
      return { ...state, selectedId: null };
    case "step": {
      const current = currentId(state);
      if (current === null) return state;
      const next = state.order[state.order.indexOf(current) + action.delta];
      if (next === undefined) return state;
      // Stepping onto the newest visual resumes following.
      return { ...state, selectedId: next === state.order[state.order.length - 1] ? null : next };
    }
    case "toggle-pin":
      if (!(action.id in state.byId)) return state;
      return {
        ...state,
        pinned: state.pinned.includes(action.id)
          ? state.pinned.filter((id) => id !== action.id)
          : [...state.pinned, action.id],
      };
    case "restore": {
      const byId = { ...state.byId };
      const earlier: string[] = [];
      for (const visual of action.visuals) {
        if (visual.id in state.byId) continue;
        byId[visual.id] = visual;
        earlier.push(visual.id);
      }
      const pinned = [...state.pinned, ...action.pinned.filter((id) => id in byId && !state.pinned.includes(id))];
      return { ...state, byId, order: [...earlier, ...state.order], pinned };
    }
    default:
      return assertNever(action);
  }
}

function assertNever(x: never): never {
  throw new Error(`Unhandled action: ${JSON.stringify(x)}`);
}

function currentId(state: VisualsState): string | null {
  return state.selectedId ?? state.order[state.order.length - 1] ?? null;
}

// Derived views: history and pinned lists are never stored separately.
export function selectCurrent(state: VisualsState): PrototypeVisual | null {
  const id = currentId(state);
  return id === null ? null : (state.byId[id] ?? null);
}

export function selectHistory(state: VisualsState): PrototypeVisual[] {
  return state.order.flatMap((id) => state.byId[id] ?? []);
}

export function selectPinned(state: VisualsState): PrototypeVisual[] {
  return state.pinned.flatMap((id) => state.byId[id] ?? []);
}

export function isFollowingLatest(state: VisualsState): boolean {
  return state.selectedId === null;
}
