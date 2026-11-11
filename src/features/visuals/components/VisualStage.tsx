import type { Dispatch } from "react";
import { Icon } from "../../../components/Icon";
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
    <section className="stage-wrap" aria-label="Visuals">
      {current ? (
        <div className="stage">
          <div className="stage-main">
            <div
              className="stage-toolbar"
              role="group"
              aria-label="Visual controls"
            >
              <button
                type="button"
                disabled={index <= 0}
                onClick={() => dispatch({ type: "step", delta: -1 })}
              >
                <Icon name="prev" />
                <span className="btn-label">Previous</span>
              </button>
              <button
                type="button"
                disabled={index < 0 || index >= history.length - 1}
                onClick={() => dispatch({ type: "step", delta: 1 })}
              >
                <span className="btn-label">Next</span>
                <Icon name="next" />
              </button>
              <p className="stage-position" role="status">
                {index + 1} of {history.length}
                {isFollowingLatest(state) && (
                  <span className="btn-label"> (live)</span>
                )}
              </p>
              {!isFollowingLatest(state) && (
                <button
                  type="button"
                  onClick={() => dispatch({ type: "follow-latest" })}
                >
                  <Icon name="latest" />
                  <span className="btn-label">Jump to latest</span>
                </button>
              )}
              <button
                type="button"
                aria-pressed={isPinned}
                onClick={() => dispatch({ type: "toggle-pin", id: current.id })}
              >
                <Icon name="pin" />
                <span className="btn-label">{isPinned ? "Unpin" : "Pin"}</span>
              </button>
              <button type="button" onClick={() => saveVisual(current)}>
                <Icon name="save" />
                <span className="btn-label">Save</span>
              </button>
            </div>

            {/* key replays the arrival motion when the shown visual changes */}
            <VisualFigure
              key={current.id}
              visual={current}
              number={index + 1}
            />
          </div>

          <div className="stage-side">
            <nav aria-label="Visual history">
              <h2>History</h2>
              <ol>
                {history.map((visual, i) => {
                  const isCurrent = visual.id === current.id;
                  return (
                    <li key={visual.id}>
                      <button
                        type="button"
                        aria-current={isCurrent ? "true" : undefined}
                        onClick={() =>
                          dispatch({ type: "select", id: visual.id })
                        }
                      >
                        <span className="icon-slot">
                          {isCurrent && <Icon name="current" />}
                        </span>
                        <span className="fig-ref">Fig. {i + 1}</span>
                        {kindLabel(visual.kind)}: {visual.title}
                      </button>
                    </li>
                  );
                })}
              </ol>
            </nav>
            <nav aria-label="Pinned visuals">
              <h2>Pinned</h2>
              {pinned.length === 0 ? (
                <p className="placeholder">
                  Nothing pinned yet. Pin a visual to keep it here.
                </p>
              ) : (
                <ul>
                  {pinned.map((visual) => (
                    <li key={visual.id}>
                      <button
                        type="button"
                        onClick={() =>
                          dispatch({ type: "select", id: visual.id })
                        }
                      >
                        <Icon name="pin" />
                        {kindLabel(visual.kind)}: {visual.title}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </nav>
          </div>
        </div>
      ) : (
        <div className="stage-empty">
          <h2>No visuals yet</h2>
          <p>
            Visuals mentioned in the lecture will appear here as they are
            recognized: graphs, equations, timelines and more.
          </p>
          {/* Prototype aid: removed once the extraction pipeline feeds this state. */}
          <button
            type="button"
            onClick={() =>
              sampleVisuals.forEach((visual) =>
                dispatch({ type: "upsert", visual }),
              )
            }
          >
            Load sample visuals
          </button>
        </div>
      )}
    </section>
  );
}
