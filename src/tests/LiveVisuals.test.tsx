import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import App from "../App";

// The page's live socket, end to end inside the app: transcript goes out through
// the sink, and a visual.upsert from the server lands on the visual stage.

class FakeWebSocket {
  static all: FakeWebSocket[] = [];
  readyState = 0;
  sent: Record<string, unknown>[] = [];
  onopen: ((e: unknown) => void) | null = null;
  onmessage: ((e: { data: unknown }) => void) | null = null;
  onclose: ((e: { code: number }) => void) | null = null;
  onerror: ((e: unknown) => void) | null = null;
  constructor(readonly url: string) {
    FakeWebSocket.all.push(this);
  }
  send(data: string) {
    this.sent.push(JSON.parse(data) as Record<string, unknown>);
  }
  close() {
    this.readyState = 3;
  }
}

class FakeRecognition {
  static latest: FakeRecognition | null = null;
  continuous = false;
  interimResults = false;
  lang = "";
  onresult: ((event: unknown) => void) | null = null;
  onerror: ((event: unknown) => void) | null = null;
  onend: (() => void) | null = null;
  start = vi.fn();
  stop = vi.fn();
  abort = vi.fn();
  constructor() {
    FakeRecognition.latest = this;
  }
}

beforeEach(() => {
  FakeWebSocket.all = [];
  vi.stubGlobal("WebSocket", FakeWebSocket);
  vi.stubGlobal("SpeechRecognition", FakeRecognition);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("live visuals", () => {
  it("sends final transcript and shows the visual the server returns", () => {
    render(
      <MemoryRouter initialEntries={["/class/general"]}>
        <App />
      </MemoryRouter>,
    );
    const socket = FakeWebSocket.all.at(-1)!;
    expect(socket.url).toMatch(/\/ws$/);
    act(() => {
      socket.readyState = 1;
      socket.onopen?.({});
    });
    act(() => socket.onmessage?.({ data: JSON.stringify({ type: "session.status", seq: 1, state: "ready", resumed: false }) }));
    expect(screen.getByText("Visuals connected")).toBeTruthy();

    act(() => screen.getByRole("button", { name: "Start listening" }).click());
    act(() =>
      FakeRecognition.latest?.onresult?.({
        resultIndex: 0,
        results: [{ 0: { transcript: "the quadratic formula" }, isFinal: true }],
      }),
    );
    expect(socket.sent.map((m) => m["type"])).toEqual(["session.start", "transcript.segment"]);
    expect(socket.sent[1]).toMatchObject({ text: "the quadratic formula" });

    act(() =>
      socket.onmessage?.({
        data: JSON.stringify({
          type: "visual.upsert",
          seq: 2,
          visual: {
            id: "vis-1",
            title: "Quadratic formula",
            mode: "static",
            confidence: 0.9,
            sourceSpan: { startMs: 0, endMs: 1000 },
            filled: { templateId: "math.formula", payload: { latex: "x^2", spokenForm: "x squared" } },
            generator: "model",
          },
        }),
      }),
    );
    expect(screen.getByRole("figure").textContent).toContain("Quadratic formula");
    expect(screen.getByRole("figure").textContent).toContain("x squared");
  });
});
