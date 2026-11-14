import { useCallback, useEffect, useState } from "react";
import {
  DEFAULT_SETTINGS,
  applySettings,
  loadSettings,
  saveSettings,
  type DisplaySettings,
} from "./displaySettings";

export function useDisplaySettings() {
  const [settings, setSettings] = useState<DisplaySettings>(loadSettings);

  useEffect(() => {
    applySettings(settings);
    saveSettings(settings);
  }, [settings]);

  const update = useCallback(
    <K extends keyof DisplaySettings>(key: K, value: DisplaySettings[K]) =>
      setSettings((s) => ({ ...s, [key]: value })),
    [],
  );

  const reset = useCallback(
    () => setSettings((s) => ({ ...DEFAULT_SETTINGS, boardShare: s.boardShare })),
    [],
  );

  return { settings, update, reset };
}
