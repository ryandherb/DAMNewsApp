// Where the student's classes live. Two implementations behind one interface, so
// the dashboard doesn't care which: this device's storage (the default, and the
// fallback when no one is signed in) or the database (features/saved).
import {
  DEFAULT_CLASSES,
  classesReducer,
  loadClasses,
  newClassId,
  saveClasses,
  type ClassInfo,
  type Subject,
} from "./classes";

export type DataResult<T = void> = { ok: true; value: T } | { ok: false; error: string };

export interface NewClass {
  name: string;
  subject: Subject;
  term: string;
}

export interface ClassesStore {
  /** "device": this browser only. "database": the signed-in student's account. */
  readonly kind: "device" | "database";
  /** Synchronous first paint, when the store can give one (device storage can). */
  initial?(): ClassInfo[];
  list(): Promise<DataResult<ClassInfo[]>>;
  add(input: NewClass): Promise<DataResult<ClassInfo>>;
  /** Deleting a class also deletes its saved lectures and figures. */
  remove(id: string): Promise<DataResult>;
  /** Device storage keeps at least one class; the database allows none. */
  readonly keepsOne: boolean;
}

export function createDeviceClassesStore(): ClassesStore {
  return {
    kind: "device",
    keepsOne: true,
    initial: () => loadClasses().classes,
    async list() {
      return { ok: true, value: loadClasses().classes };
    },
    async add(input) {
      const before = loadClasses();
      const id = newClassId();
      const after = classesReducer(before, { type: "add", id, ...input });
      const added = after.classes.find((c) => c.id === id);
      if (!added) return { ok: false, error: "Couldn't add that class." };
      saveClasses(after);
      return { ok: true, value: added };
    },
    async remove(id) {
      const before = loadClasses();
      const after = classesReducer(before, { type: "remove", id });
      saveClasses(after);
      return { ok: true, value: undefined };
    },
  };
}

// "Last opened" is a per-device convenience in both modes, not account data.
const LAST_OPENED_KEY = "last-opened-class";

export function loadLastOpened(): string | null {
  try {
    return localStorage.getItem(LAST_OPENED_KEY) ?? loadClasses().activeId ?? DEFAULT_CLASSES.activeId;
  } catch {
    return null;
  }
}

export function saveLastOpened(id: string) {
  try {
    localStorage.setItem(LAST_OPENED_KEY, id);
  } catch {
    // Private browsing can block storage; it just won't be remembered.
  }
}
