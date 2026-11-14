import { useEffect, useReducer } from "react";
import { classesReducer, loadClasses, saveClasses, selectActiveClass } from "./classes";

export function useClasses() {
  const [state, dispatch] = useReducer(classesReducer, undefined, loadClasses);

  useEffect(() => saveClasses(state), [state]);

  return { state, active: selectActiveClass(state), dispatch };
}
