import { useEffect, useReducer } from "react";
import { VisualStage } from "./VisualStage";
import { visualsReducer } from "../visualsState";
import { loadClassVisuals, saveClassVisuals } from "../visualsStorage";

/**
 * The visual stage for one class: loads that class's figures and favorites and
 * saves them as they change. Render it with `key={classId}` so switching class
 * starts from that class's own saved state.
 */
export function ClassVisualStage({ classId }: { classId: string }) {
  const [state, dispatch] = useReducer(visualsReducer, classId, loadClassVisuals);

  useEffect(() => saveClassVisuals(classId, state), [classId, state]);

  return <VisualStage state={state} dispatch={dispatch} />;
}
