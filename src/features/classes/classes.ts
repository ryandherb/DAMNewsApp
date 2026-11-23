// Classes the student files their lectures under. Mirrors the shape of the
// `classes` table (supabase/migrations/*_classes_and_sessions.sql) so this local
// store can be swapped for the database without changing the UI.
import { z } from "zod";

export const SUBJECTS = {
  math: "Math",
  econ: "Economics",
  history: "History",
  other: "Other",
} as const;

export type Subject = keyof typeof SUBJECTS;

export const ClassInfoSchema = z.object({
  id: z.string().min(1).max(100),
  name: z.string().trim().min(1).max(200),
  subject: z.enum(["math", "econ", "history", "other"]),
  term: z.string().max(50),
});

export type ClassInfo = z.infer<typeof ClassInfoSchema>;

const ClassesStateSchema = z.object({
  classes: z.array(ClassInfoSchema).min(1).max(100),
  activeId: z.string(),
});

export type ClassesState = z.infer<typeof ClassesStateSchema>;

export const DEFAULT_CLASSES: ClassesState = {
  classes: [{ id: "general", name: "General", subject: "other", term: "" }],
  activeId: "general",
};

export type ClassesAction =
  | { type: "add"; id: string; name: string; subject: Subject; term: string }
  | { type: "select"; id: string }
  | { type: "remove"; id: string };

export function classesReducer(state: ClassesState, action: ClassesAction): ClassesState {
  switch (action.type) {
    case "add": {
      const name = action.name.trim().slice(0, 200);
      if (!name || state.classes.length >= 100) return state;
      const added: ClassInfo = {
        id: action.id,
        name,
        subject: action.subject,
        term: action.term.trim().slice(0, 50),
      };
      // activeId means "last opened", so adding a class doesn't change it.
      return { ...state, classes: [...state.classes, added] };
    }
    case "select":
      return state.classes.some((c) => c.id === action.id) ? { ...state, activeId: action.id } : state;
    case "remove": {
      // There is always at least one class to file visuals under.
      if (state.classes.length <= 1) return state;
      const classes = state.classes.filter((c) => c.id !== action.id);
      if (classes.length === state.classes.length) return state;
      const activeId = state.activeId === action.id ? classes[0]!.id : state.activeId;
      return { classes, activeId };
    }
    default:
      return assertNever(action);
  }
}

function assertNever(x: never): never {
  throw new Error(`Unhandled action: ${JSON.stringify(x)}`);
}

export function selectActiveClass(state: ClassesState): ClassInfo {
  return state.classes.find((c) => c.id === state.activeId) ?? state.classes[0]!;
}

const STORAGE_KEY = "classes";

export function parseClasses(raw: unknown): ClassesState {
  const parsed = ClassesStateSchema.safeParse(raw);
  if (!parsed.success) return DEFAULT_CLASSES;
  const { classes, activeId } = parsed.data;
  return { classes, activeId: classes.some((c) => c.id === activeId) ? activeId : classes[0]!.id };
}

export function loadClasses(): ClassesState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? parseClasses(JSON.parse(raw)) : DEFAULT_CLASSES;
  } catch {
    return DEFAULT_CLASSES;
  }
}

export function saveClasses(state: ClassesState) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Private browsing can block storage; classes just won't persist.
  }
}

export function newClassId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `class-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}
