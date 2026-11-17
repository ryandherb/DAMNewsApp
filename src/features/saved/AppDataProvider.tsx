import { useEffect, useMemo, useRef, type ReactNode } from "react";
import { useAuth } from "../auth";
import { getSupabase, type AppSupabaseClient } from "../db/client";
import { DataProvider, deviceData } from "./dataContext";
import { createDatabaseData } from "./databaseData";

interface AppDataProviderProps {
  /** Tests pass a fake. Omit to use the browser client from VITE_SUPABASE_* settings. */
  db?: AppSupabaseClient | null;
  children: ReactNode;
}

/**
 * Picks the app's data source from who is signed in: their account once they are,
 * this browser's storage otherwise (signed out, or Supabase not set up). Goes inside
 * AuthProvider.
 */
export function AppDataProvider({ db, children }: AppDataProviderProps) {
  const { state } = useAuth();
  const client = db === undefined ? getSupabase() : db;
  const userId = state.status === "signed-in" ? state.user.id : null;

  // The live socket reads the token when it connects, so keep the latest one at hand.
  // Supabase refreshes it about hourly; onAuthStateChange reports each refresh.
  const tokenRef = useRef<string | null>(null);
  useEffect(() => {
    tokenRef.current = null;
    if (!client || !userId) return;
    let active = true;
    void client.auth.getSession().then(({ data }) => {
      if (active) tokenRef.current = data.session?.access_token ?? null;
    });
    const { data } = client.auth.onAuthStateChange((_event, session) => {
      tokenRef.current = session?.access_token ?? null;
    });
    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, [client, userId]);

  const value = useMemo(
    () =>
      client && userId
        ? createDatabaseData(client, { userId, getAccessToken: () => tokenRef.current })
        : deviceData,
    [client, userId],
  );

  return <DataProvider value={value}>{children}</DataProvider>;
}
