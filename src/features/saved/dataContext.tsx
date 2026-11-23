import { createContext, useContext, type ReactNode } from "react";
import { createDeviceClassesStore, type ClassesStore } from "../classes/classesStore";
import { createDeviceVisualsStore, type SavedVisualsStore } from "../visuals/savedVisualsStore";
import type { LiveCredentials } from "../live/liveConnection";

/**
 * Where the app keeps the student's classes and figures, and what it tells the live
 * server so the lecture is saved. One value for the whole app: device storage until
 * someone signs in, then their account (createDatabaseData).
 */
export interface AppData {
  classes: ClassesStore;
  visuals: SavedVisualsStore;
  /** Login and class for session.start; null means the server won't save. */
  credentials(classId: string): LiveCredentials | null;
}

/** This browser only: the default, and what tests and signed-out use get. */
export const deviceData: AppData = {
  classes: createDeviceClassesStore(),
  visuals: createDeviceVisualsStore(),
  credentials: () => null,
};

const DataContext = createContext<AppData>(deviceData);

export function DataProvider({ value, children }: { value: AppData; children: ReactNode }) {
  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
}

export function useData(): AppData {
  return useContext(DataContext);
}
