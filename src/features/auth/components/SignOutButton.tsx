import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { LogOut } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { useAuth } from "../AuthContext";

/**
 * Signs out and returns to the sign-in page.
 *
 * When sign-in is off (no Supabase settings, development only) there is no session to
 * end, so it's a plain link back to the sign-in page.
 */
export function SignOutButton() {
  const { state, client } = useAuth();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (state.status !== "signed-in" || !client) {
    return (
      <Link to="/" className={buttonVariants({ variant: "ghost", size: "sm" })}>
        <LogOut aria-hidden="true" />
        Sign out
      </Link>
    );
  }

  const signOut = async () => {
    setBusy(true);
    setError(null);
    const result = await client.signOut();
    setBusy(false);
    if (!result.ok) {
      setError(result.error.message);
      return;
    }
    navigate("/", { replace: true });
  };

  return (
    <>
      {error && (
        <p role="alert" className="m-0 text-sm text-destructive">
          {error}
        </p>
      )}
      <Button variant="ghost" size="sm" onClick={() => void signOut()} disabled={busy}>
        <LogOut aria-hidden="true" />
        {busy ? "Signing out…" : "Sign out"}
      </Button>
    </>
  );
}
