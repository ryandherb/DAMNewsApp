import { useEffect, useMemo, useState, type ReactNode } from "react";
import { getSupabase } from "../db/client";
import { AuthContext, type AuthState } from "./AuthContext";
import { createSupabaseAuthClient, type AuthClient, type AuthUser } from "./authClient";

function defaultClient(): AuthClient | null {
  const supabase = getSupabase();
  return supabase ? createSupabaseAuthClient(supabase.auth) : null;
}

interface AuthProviderProps {
  /** Tests pass a fake. Omit to use Supabase from the VITE_SUPABASE_* settings; null turns auth off. */
  client?: AuthClient | null;
  children: ReactNode;
}

/** Tracks who is signed in for the whole app. Wrap the router in it once (main.tsx). */
export function AuthProvider({ client, children }: AuthProviderProps) {
  const resolved = useMemo(() => (client === undefined ? defaultClient() : client), [client]);
  const [state, setState] = useState<AuthState>(resolved ? { status: "loading" } : { status: "unconfigured" });

  useEffect(() => {
    if (!resolved) return;
    let active = true;
    const apply = (user: AuthUser | null) => {
      if (active) setState(user ? { status: "signed-in", user } : { status: "signed-out" });
    };
    const unsubscribe = resolved.onChange(apply);
    resolved.currentUser().then(apply, () => {
      // Treat an unreadable session as signed out; the user can sign in again.
      console.warn("auth: could not read the saved session");
      apply(null);
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, [resolved]);

  const value = useMemo(() => ({ state, client: resolved }), [state, resolved]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
