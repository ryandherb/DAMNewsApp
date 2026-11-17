import { createContext, useContext } from "react";
import type { AuthClient, AuthUser } from "./authClient";

export type AuthState =
  | { status: "loading" }
  | { status: "signed-in"; user: AuthUser }
  | { status: "signed-out" }
  /** Supabase isn't configured (no VITE_SUPABASE_* values), or there's no AuthProvider. */
  | { status: "unconfigured" };

export interface AuthContextValue {
  state: AuthState;
  client: AuthClient | null;
}

// Without an AuthProvider (e.g. tests that render <App /> directly), auth counts as
// not set up, so RequireAuth lets the page through in development builds.
export const AuthContext = createContext<AuthContextValue>({ state: { status: "unconfigured" }, client: null });

export function useAuth(): AuthContextValue {
  return useContext(AuthContext);
}
