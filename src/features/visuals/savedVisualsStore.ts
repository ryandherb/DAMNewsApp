// Where a class's figures and favorites are kept between visits. The device store
// saves them in this browser; the database store (features/saved) loads what the
// server saved and stores favorites in the student's account.
import type { PrototypeVisual, VisualsState } from "./visualsState";
import { loadClassVisuals, saveClassVisuals } from "./visualsStorage";

export type SavedResult<T = void> = { ok: true; value: T } | { ok: false; error: string };

export interface SavedClassVisuals {
  /** Oldest first. */
  visuals: PrototypeVisual[];
  /** Ids of the favorites. */
  favorites: string[];
}

export interface SavedVisualsStore {
  readonly kind: "device" | "database";
  /** Synchronous first paint, when the store can give one (device storage can). */
  initial?(classId: string): VisualsState;
  /** Earlier lectures' figures for a class. */
  load?(classId: string): Promise<SavedResult<SavedClassVisuals>>;
  /** Device storage: keep the whole state after every change. */
  persist?(classId: string, state: VisualsState): void;
  /** Database: star or unstar one saved figure. */
  setFavorite?(visualId: string, favorite: boolean): Promise<SavedResult>;
  /** Counts available right away, when the store can give them (device storage can). */
  countsNow?(classIds: string[]): Record<string, { figures: number; favorites: number }>;
  /** Figure and favorite counts per class, for the dashboard. */
  counts(classIds: string[]): Promise<SavedResult<Record<string, { figures: number; favorites: number }>>>;
}

export function createDeviceVisualsStore(): SavedVisualsStore {
  const countsNow = (classIds: string[]) =>
    Object.fromEntries(
      classIds.map((id) => {
        const v = loadClassVisuals(id);
        return [id, { figures: v.order.length, favorites: v.pinned.length }];
      }),
    );
  return {
    kind: "device",
    initial: loadClassVisuals,
    persist: saveClassVisuals,
    countsNow,
    async counts(classIds) {
      return { ok: true, value: countsNow(classIds) };
    },
  };
}
