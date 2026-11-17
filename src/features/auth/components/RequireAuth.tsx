import type { ReactNode } from "react";
import { Navigate } from "react-router-dom";
import { TriangleAlert } from "lucide-react";
import { assertNever } from "../../pipeline/result";
import { useAuth } from "../AuthContext";

/**
 * Shows its children only to a signed-in user; everyone else goes to the sign-in page.
 *
 * When Supabase isn't configured, development builds (and tests) let the page through
 * with a note, so teammates can work on the app without running Supabase. Production
 * builds never do.
 */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { state } = useAuth();
  switch (state.status) {
    case "signed-in":
      return children;
    case "loading":
      return (
        <main className="modern grid min-h-svh place-items-center p-4">
          <p role="status" className="m-0 text-muted-foreground">
            Checking your sign-in…
          </p>
        </main>
      );
    case "signed-out":
      return <Navigate to="/" replace />;
    case "unconfigured":
      if (import.meta.env.DEV) {
        return (
          <>
            <p className="m-0 border-b bg-secondary px-4 py-1.5 text-center text-sm text-secondary-foreground">
              Sign-in is off: set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in .env to turn it on.
            </p>
            {children}
          </>
        );
      }
      return (
        <main className="modern grid min-h-svh place-items-center p-4">
          <p
            role="alert"
            className="m-0 flex items-start gap-2.5 rounded-lg border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-sm"
          >
            <TriangleAlert className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden="true" />
            Sign-in isn't available right now. Please try again later.
          </p>
        </main>
      );
    default:
      return assertNever(state);
  }
}
