import { useCallback, useEffect, useState } from "react";
import type { ClassInfo } from "./classes";
import {
  loadLastOpened,
  saveLastOpened,
  type ClassesStore,
  type NewClass,
} from "./classesStore";

export type ClassesStatus = "loading" | "ready" | "error";

/** The student's classes from whichever store is active (device or database). */
export function useClasses(store: ClassesStore) {
  const [classes, setClasses] = useState<ClassInfo[]>(() => store.initial?.() ?? []);
  const [status, setStatus] = useState<ClassesStatus>(() => (store.initial ? "ready" : "loading"));
  const [error, setError] = useState<string | null>(null);
  const [lastOpenedId, setLastOpenedId] = useState<string | null>(loadLastOpened);

  useEffect(() => {
    let cancelled = false;
    void store.list().then((result) => {
      if (cancelled) return;
      if (result.ok) {
        setClasses(result.value);
        setStatus("ready");
      } else {
        setError(result.error);
        setStatus("error");
      }
    });
    return () => {
      cancelled = true;
    };
  }, [store]);

  const add = useCallback(
    async (input: NewClass) => {
      const result = await store.add(input);
      if (result.ok) {
        setClasses((list) => [...list, result.value]);
        setError(null);
      } else {
        setError(result.error);
      }
      return result.ok;
    },
    [store],
  );

  const remove = useCallback(
    async (id: string) => {
      const result = await store.remove(id);
      if (result.ok) {
        setClasses((list) => list.filter((c) => c.id !== id));
        setError(null);
      } else {
        setError(result.error);
      }
      return result.ok;
    },
    [store],
  );

  const markOpened = useCallback((id: string) => {
    saveLastOpened(id);
    setLastOpenedId(id);
  }, []);

  return {
    status,
    error,
    classes,
    lastOpenedId,
    canDelete: !store.keepsOne || classes.length > 1,
    add,
    remove,
    markOpened,
  };
}
