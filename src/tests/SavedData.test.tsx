import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import App from "../App";
import { DataProvider, type AppData } from "../features/saved/dataContext";
import type { PrototypeVisual } from "../features/visuals/visualsState";

// The dashboard and lecture page running against a signed-in student's account,
// with a fake store in place of the database.

const CLASS_ID = "c1000000-0000-4000-8000-000000000000";
const saved: PrototypeVisual = {
  id: "vis-11111111-0000-4000-8000-000000000000",
  kind: "equation",
  title: "Quadratic formula",
  description: "x squared",
  confidence: 0.9,
  latex: "x^2",
};

function accountData(overrides: Partial<AppData["visuals"]> = {}) {
  const setFavorite = vi.fn(async () => ({ ok: true as const, value: undefined }));
  const data: AppData = {
    classes: {
      kind: "database",
      keepsOne: false,
      list: async () => ({ ok: true, value: [{ id: CLASS_ID, name: "ECON 101", subject: "econ", term: "Fall 2026" }] }),
      add: async (input) => ({ ok: true, value: { id: "new", ...input } }),
      remove: async () => ({ ok: true, value: undefined }),
    },
    visuals: {
      kind: "database",
      load: async () => ({ ok: true, value: { visuals: [saved], favorites: [] } }),
      setFavorite,
      counts: async () => ({ ok: true, value: { [CLASS_ID]: { figures: 3, favorites: 1 } } }),
      ...overrides,
    },
    credentials: (classId) => ({ token: "t", classId }),
  };
  return { data, setFavorite };
}

const renderWith = (data: AppData, path: string) =>
  render(
    <DataProvider value={data}>
      <MemoryRouter initialEntries={[path]}>
        <App />
      </MemoryRouter>
    </DataProvider>,
  );

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal("SpeechRecognition", class {});
  vi.stubGlobal("WebSocket", undefined);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("with a signed-in account", () => {
  it("shows the account's classes and their counts on the dashboard", async () => {
    renderWith(accountData().data, "/dashboard");
    expect(screen.getByRole("status").textContent).toContain("Loading your classes");
    const card = await screen.findByRole("link", { name: /ECON 101/ });
    expect(card.textContent).toMatch(/3 figures/);
    expect(card.textContent).toMatch(/1 favorite(?!s)/);
  });

  it("loads earlier lectures' figures onto the board and saves a star to the account", async () => {
    const { data, setFavorite } = accountData();
    renderWith(data, `/class/${CLASS_ID}`);
    const figure = await screen.findByRole("figure");
    expect(figure.textContent).toContain("Quadratic formula");

    const star = screen.getByRole("button", { name: "Favorite" });
    await act(async () => {
      fireEvent.click(star);
    });
    expect(setFavorite).toHaveBeenCalledWith(saved.id, true);
    expect(star.getAttribute("aria-pressed")).toBe("true");
  });

  it("takes the star back and says so when the account can't be updated", async () => {
    const { data } = accountData({ setFavorite: async () => ({ ok: false, error: "Couldn't save that favorite." }) });
    renderWith(data, `/class/${CLASS_ID}`);
    await screen.findByRole("figure");
    const star = screen.getByRole("button", { name: "Favorite" });
    await act(async () => {
      fireEvent.click(star);
    });
    expect(star.getAttribute("aria-pressed")).toBe("false");
    expect(screen.getByText("Couldn't save that favorite.")).toBeTruthy();
  });

  it("shows an empty dashboard when the account has no classes yet", async () => {
    const { data } = accountData();
    renderWith({ ...data, classes: { ...data.classes, list: async () => ({ ok: true, value: [] }) } }, "/dashboard");
    expect(await screen.findByText("No classes yet.")).toBeTruthy();
  });
});
