import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import App from "../App";

class FakeRecognition {
  static instances: FakeRecognition[] = [];
  static failOnStart = false;

  continuous = false;
  interimResults = false;
  lang = "";
  onresult: ((event: unknown) => void) | null = null;
  onerror: ((event: unknown) => void) | null = null;
  onend: (() => void) | null = null;
  stop = vi.fn();
  abort = vi.fn();

  constructor() {
    FakeRecognition.instances.push(this);
  }

  start() {
    if (FakeRecognition.failOnStart) throw new Error("InvalidStateError");
  }

  emit(results: { text: string; isFinal: boolean }[], resultIndex = 0) {
    act(() =>
      this.onresult?.({
        resultIndex,
        results: results.map((r) => ({ 0: { transcript: r.text }, isFinal: r.isFinal })),
      }),
    );
  }

  fail(error: string) {
    act(() => this.onerror?.({ error }));
  }

  end() {
    act(() => this.onend?.());
  }
}

const renderApp = (path = "/class/general") =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );

const latest = () => FakeRecognition.instances.at(-1)!;
const startButton = () => screen.getByRole("button", { name: "Start listening" });
const stopButton = () => screen.getByRole("button", { name: "Stop listening" });
const passRestartDelay = () => act(() => vi.advanceTimersByTime(1000));

beforeEach(() => {
  vi.useFakeTimers();
  FakeRecognition.instances = [];
  FakeRecognition.failOnStart = false;
  localStorage.clear();
  vi.stubGlobal("SpeechRecognition", FakeRecognition);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("transcribing", () => {
  it("configures continuous recognition with interim results", () => {
    renderApp();
    fireEvent.click(startButton());
    expect(latest().continuous).toBe(true);
    expect(latest().interimResults).toBe(true);
    expect(latest().lang).toBe("en-US");
    expect(screen.getByRole("status").textContent).toContain("Listening");
  });

  it("announces final text but not interim text", () => {
    renderApp();
    fireEvent.click(startButton());
    latest().emit([
      { text: "the slope is two", isFinal: true },
      { text: "and the inter", isFinal: false },
    ]);

    const log = screen.getByRole("log");
    expect(log.getAttribute("aria-live")).toBe("polite");
    expect(log.textContent).toContain("the slope is two");
    expect(log.textContent).not.toContain("and the inter");
    expect(screen.getByText("and the inter").getAttribute("aria-hidden")).toBe("true");
  });

  it("clears the transcript", () => {
    renderApp();
    fireEvent.click(startButton());
    latest().emit([{ text: "hello", isFinal: true }]);
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(screen.queryByText("hello")).toBeNull();
  });
});

describe("undoing a clear", () => {
  it("restores the cleared lines, keeping anything heard since", () => {
    renderApp();
    fireEvent.click(startButton());
    latest().emit([{ text: "first point", isFinal: true }]);
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(screen.queryByText("first point")).toBeNull();

    latest().emit([{ text: "first point", isFinal: true }, { text: "second point", isFinal: true }], 1);
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(screen.getByRole("log").textContent).toBe("first pointsecond point");
    expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
  });

  it("stops offering undo after ten seconds", () => {
    renderApp();
    fireEvent.click(startButton());
    latest().emit([{ text: "gone", isFinal: true }]);
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    act(() => vi.advanceTimersByTime(10_000));
    expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
  });
});

describe("highlighting", () => {
  const marks = () => Array.from(screen.getByRole("log").querySelectorAll("mark"));

  it("marks formulas and terms in final text without changing the text", () => {
    renderApp();
    fireEvent.click(startButton());
    latest().emit([
      { text: "remember F equals m a", isFinal: true },
      { text: "this is called inertia", isFinal: true },
    ]);

    expect(marks().map((m) => [m.dataset.kind, m.textContent])).toEqual([
      ["formula", "F equals m a"],
      ["term", "inertia"],
    ]);
    expect(screen.getByRole("log").textContent).toBe("remember F equals m athis is called inertia");
  });

  it("holds back a phrase at the tail of interim text", () => {
    renderApp();
    fireEvent.click(startButton());
    latest().emit([{ text: "so F equals m a", isFinal: false }]);
    expect(document.querySelector(".interim mark")).toBeNull();

    latest().emit([{ text: "so F equals m a and then", isFinal: false }]);
    expect(document.querySelector(".interim mark")?.textContent).toBe("F equals m");
  });

  it("can be turned off and remembers the choice", () => {
    const { unmount } = renderApp();
    fireEvent.click(startButton());
    latest().emit([{ text: "this is called inertia", isFinal: true }]);
    const toggle = screen.getByRole("button", { name: "Highlight key phrases" });
    expect(toggle.getAttribute("aria-pressed")).toBe("true");

    fireEvent.click(toggle);
    expect(marks()).toEqual([]);
    expect(toggle.getAttribute("aria-pressed")).toBe("false");

    unmount();
    renderApp();
    expect(
      screen.getByRole("button", { name: "Highlight key phrases" }).getAttribute("aria-pressed"),
    ).toBe("false");
  });
});

describe("restarting", () => {
  it("starts a new session when the browser ends one", () => {
    renderApp();
    fireEvent.click(startButton());
    latest().emit([{ text: "before", isFinal: true }]);
    latest().end();
    passRestartDelay();

    expect(FakeRecognition.instances).toHaveLength(2);
    latest().emit([{ text: "after", isFinal: true }]);
    expect(screen.getByRole("log").textContent).toContain("before");
    expect(screen.getByRole("log").textContent).toContain("after");
    expect(screen.getByRole("status").textContent).toContain("Listening");
  });

  it("does not restart after the user stops", () => {
    renderApp();
    fireEvent.click(startButton());
    fireEvent.click(stopButton());
    expect(latest().stop).toHaveBeenCalled();
    latest().end();
    passRestartDelay();

    expect(FakeRecognition.instances).toHaveLength(1);
    expect(screen.getByRole("status").textContent).toContain("Stopped");
  });

  it("cancels a pending restart when the user stops", () => {
    renderApp();
    fireEvent.click(startButton());
    latest().end();
    fireEvent.click(stopButton());
    passRestartDelay();
    expect(FakeRecognition.instances).toHaveLength(1);
  });

  it("reuses the winding-down session when restarted quickly", () => {
    renderApp();
    fireEvent.click(startButton());
    fireEvent.click(stopButton());
    fireEvent.click(startButton());
    expect(FakeRecognition.instances).toHaveLength(1);

    latest().end();
    passRestartDelay();
    expect(FakeRecognition.instances).toHaveLength(2);
  });

  it("keeps words that were never finalized when a session ends", () => {
    renderApp();
    fireEvent.click(startButton());
    latest().emit([{ text: "cut off", isFinal: false }]);
    latest().end();
    expect(screen.getByRole("log").textContent).toContain("cut off");
  });

  it("gives up and says so when sessions keep ending immediately", () => {
    renderApp();
    fireEvent.click(startButton());
    for (let i = 0; i < 5; i++) {
      latest().end();
      passRestartDelay();
    }
    expect(FakeRecognition.instances).toHaveLength(5);
    expect(screen.getByRole("alert").textContent).toContain("stopped unexpectedly");
    expect(screen.getByRole("status").textContent).toContain("Stopped");
  });
});

describe("errors", () => {
  it("keeps listening through no-speech", () => {
    renderApp();
    fireEvent.click(startButton());
    latest().fail("no-speech");
    latest().end();
    passRestartDelay();

    expect(screen.queryByRole("alert")).toBeNull();
    expect(FakeRecognition.instances).toHaveLength(2);
  });

  it.each([
    ["not-allowed", "denied"],
    ["audio-capture", "No microphone"],
    ["network", "internet"],
  ])("stops and explains %s", (code, message) => {
    renderApp();
    fireEvent.click(startButton());
    latest().fail(code);
    latest().end();
    passRestartDelay();

    expect(screen.getByRole("alert").textContent).toContain(message);
    expect(screen.getByRole("status").textContent).toContain("Stopped");
    expect(FakeRecognition.instances).toHaveLength(1);
  });

  it("clears the error when starting again", () => {
    renderApp();
    fireEvent.click(startButton());
    latest().fail("not-allowed");
    latest().end();
    fireEvent.click(startButton());
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("offers Try again, which restarts listening", () => {
    renderApp();
    fireEvent.click(startButton());
    latest().fail("not-allowed");
    latest().end();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByRole("status").textContent).toContain("Listening");
    expect(FakeRecognition.instances).toHaveLength(2);
  });

  it("reports a failure to start", () => {
    FakeRecognition.failOnStart = true;
    renderApp();
    fireEvent.click(startButton());
    expect(screen.getByRole("alert").textContent).toContain("stopped unexpectedly");
    expect(screen.getByRole("status").textContent).toContain("Stopped");
  });

  it("points unsupported browsers to Chrome or Edge", () => {
    vi.stubGlobal("SpeechRecognition", undefined);
    vi.stubGlobal("webkitSpeechRecognition", undefined);
    renderApp();
    expect(screen.getByRole("alert").textContent).toContain("Chrome or Edge");
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("uses the webkit-prefixed constructor", () => {
    vi.stubGlobal("SpeechRecognition", undefined);
    vi.stubGlobal("webkitSpeechRecognition", FakeRecognition);
    renderApp();
    fireEvent.click(startButton());
    expect(FakeRecognition.instances).toHaveLength(1);
  });
});

const openDisplay = () => fireEvent.click(screen.getByRole("button", { name: "Display" }));

describe("text size", () => {
  it("persists changes across visits", () => {
    const { unmount } = renderApp();
    openDisplay();
    fireEvent.click(screen.getByRole("button", { name: "Larger text" }));
    expect(screen.getByText("225%")).toBeTruthy();
    unmount();

    renderApp();
    expect(screen.getByRole("region", { name: "Transcript" }).style.fontSize).toBe("225%");
    openDisplay();
    expect(screen.getByText("225%")).toBeTruthy();
  });

  it("ignores an invalid saved value", () => {
    localStorage.setItem("transcript-text-size", "9000");
    renderApp();
    expect(screen.getByRole("region", { name: "Transcript" }).style.fontSize).toBe("200%");
  });
});

describe("display settings", () => {
  it("lets the student pick the transcript and chalkboard fonts, and remembers them", () => {
    const { unmount } = renderApp();
    openDisplay();
    const [transcriptFont, boardFont] = screen.getAllByRole("combobox", { name: "Font" });
    fireEvent.change(transcriptFont!, { target: { value: "lexend" } });
    fireEvent.change(boardFont!, { target: { value: "atkinson" } });
    expect(document.documentElement.style.getPropertyValue("--font-transcript")).toContain("Lexend");
    expect(document.documentElement.style.getPropertyValue("--font-board")).toContain("Atkinson");
    unmount();

    renderApp();
    openDisplay();
    expect((screen.getAllByRole("combobox", { name: "Font" })[0] as HTMLSelectElement).value).toBe("lexend");
  });

  it("resizes the chalkboard from the keyboard", () => {
    renderApp();
    const handle = screen.getByRole("separator", { name: "Resize chalkboard" });
    expect(handle.getAttribute("aria-valuenow")).toBe("60");
    fireEvent.keyDown(handle, { key: "ArrowRight" });
    expect(handle.getAttribute("aria-valuenow")).toBe("65");
    fireEvent.keyDown(handle, { key: "End" });
    expect(handle.getAttribute("aria-valuenow")).toBe("75");
    expect(document.documentElement.style.getPropertyValue("--board-share")).toBe("75%");
  });
});

describe("dashboard", () => {
  it("lists classes, adds one, and opens each class with its own figures", () => {
    renderApp("/dashboard");
    expect(screen.getByRole("heading", { name: "Your classes" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Add class" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Class name" }), { target: { value: "ECON 101" } });
    fireEvent.click(screen.getByRole("button", { name: "Add class" }));

    // Open General and put figures on its board.
    fireEvent.click(screen.getByRole("link", { name: /General/ }));
    expect(screen.getByRole("heading", { level: 1, name: "General" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Load sample visuals" }));
    expect(screen.getByRole("figure")).toBeTruthy();

    // Back on the dashboard, General shows its figures; ECON 101 has none.
    fireEvent.click(screen.getByRole("link", { name: "Classes" }));
    expect(screen.getByRole("link", { name: /General/ }).textContent).toMatch(/5 figures/);
    fireEvent.click(screen.getByRole("link", { name: /ECON 101/ }));
    expect(screen.getByRole("heading", { level: 1, name: "ECON 101" })).toBeTruthy();
    expect(screen.queryByRole("figure")).toBeNull();
  });

  it("sends an unknown class back to the dashboard", () => {
    renderApp("/class/nope");
    expect(screen.getByRole("heading", { name: "Your classes" })).toBeTruthy();
  });

  it("sends the old single-page address to the dashboard", () => {
    renderApp("/home");
    expect(screen.getByRole("heading", { name: "Your classes" })).toBeTruthy();
  });
});
