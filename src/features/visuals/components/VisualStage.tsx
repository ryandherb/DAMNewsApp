import type { Dispatch } from "react";
import { VisualFigure, kindLabel } from "./VisualFigure";
import { sampleVisuals } from "../sampleVisuals";
import {
  isFollowingLatest,
  selectCurrent,
  selectHistory,
  selectPinned,
  type PrototypeVisual,
  type VisualsAction,
  type VisualsState,
} from "../visualsState";

function saveVisual(visual: PrototypeVisual) {
  const text = `${kindLabel(visual.kind)}: ${visual.title}\n${visual.description}\n`;
  const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `${visual.id}.txt`;
  link.click();
  URL.revokeObjectURL(url);
}

interface Props {
  state: VisualsState;
  dispatch: Dispatch<VisualsAction>;
}

export function VisualStage({ state, dispatch }: Props) {
  const current = selectCurrent(state);
  const history = selectHistory(state);
  const pinned = selectPinned(state);
  const index = current ? history.findIndex((v) => v.id === current.id) : -1;
  const isPinned = current ? state.pinned.includes(current.id) : false;

  return (
    <section className="stage" aria-label="Visuals">
      {current ? (
        <>
          <div className="stage-toolbar" role="group" aria-label="Visual controls">
            <button
              type="button"
              disabled={index <= 0}
              onClick={() => dispatch({ type: "step", delta: -1 })}
            >
              Previous
            </button>
            <button
              type="button"
              disabled={index < 0 || index >= history.length - 1}
              onClick={() => dispatch({ type: "step", delta: 1 })}
            >
              Next
            </button>
            <p className="stage-position" role="status">
              {index + 1} of {history.length}
              {isFollowingLatest(state) ? " (live)" : ""}
            </p>
            <button
              type="button"
              aria-pressed={isPinned}
              onClick={() => dispatch({ type: "toggle-pin", id: current.id })}
            >
              {isPinned ? "Unpin" : "Pin"}
            </button>
            <button type="button" onClick={() => saveVisual(current)}>
              Save
            </button>
            {!isFollowingLatest(state) && (
              <button type="button" onClick={() => dispatch({ type: "follow-latest" })}>
                Jump to latest
              </button>
            )}
          </div>

          <VisualFigure visual={current} />

          <div className="stage-lists">
            <nav aria-label="Visual history">
              <h2>History</h2>
              <ol>
                {history.map((visual) => (
                  <li key={visual.id}>
                    <button
                      type="button"
                      aria-current={visual.id === current.id ? "true" : undefined}
                      onClick={() => dispatch({ type: "select", id: visual.id })}
                    >
                      {kindLabel(visual.kind)}: {visual.title}
                    </button>
                  </li>
                ))}
              </ol>
            </nav>
            <nav aria-label="Pinned visuals">
              <h2>Pinned</h2>
              {pinned.length === 0 ? (
                <p className="placeholder">Nothing pinned.</p>
              ) : (
                <ul>
                  {pinned.map((visual) => (
                    <li key={visual.id}>
                      <button
                        type="button"
                        onClick={() => dispatch({ type: "select", id: visual.id })}
                      >
                        {kindLabel(visual.kind)}: {visual.title}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </nav>
          </div>
        </>
      ) : (
        <div className="stage-empty">
          <p className="placeholder">
            Visuals mentioned in the lecture will appear here as they are
            recognized.
          </p>
          {/* Prototype aid: removed once the extraction pipeline feeds this state. */}
          <button
            type="button"
            onClick={() =>
              sampleVisuals.forEach((visual) => dispatch({ type: "upsert", visual }))
            }
          >
            Load sample visuals
          </button>
        </div>
      )}
    </section>
  );
}
