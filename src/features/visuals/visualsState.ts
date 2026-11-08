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

export interface PrototypeVisual {
  id: string;
  kind: VisualKind;
  title: string;
  description: string;
  confidence: number;
  /** Equation source, rendered by KatexEquation. */
  latex?: string;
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
  | { type: "toggle-pin"; id: string };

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
