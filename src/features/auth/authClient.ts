import type { AuthError, Session, SupabaseClient, User } from "@supabase/supabase-js";
import { err, ok, type Result } from "../pipeline/result";

// Auth behind a small interface, so pages and tests don't depend on Supabase directly.
// Expected failures (wrong password, taken email) are values, not exceptions (CLAUDE.md).

export interface AuthUser {
  id: string;
  email: string | null;
}

export type AuthErrorKind =
  | "invalid-credentials"
  | "email-taken"
  | "weak-password"
  | "email-not-confirmed"
  | "rate-limited"
  | "network"
  | "unknown";

export interface AuthFailure {
  kind: AuthErrorKind;
  /** Safe to show the user as is. */
  message: string;
}

/** With email confirmation on, a new account isn't signed in until the link is clicked. */
export type SignUpOutcome = { kind: "signed-in"; user: AuthUser } | { kind: "confirm-email" };

export interface AuthClient {
  currentUser(): Promise<AuthUser | null>;
  /** Called on every sign-in, sign-out and session refresh. Returns an unsubscribe function. */
  onChange(listener: (user: AuthUser | null) => void): () => void;
  signIn(email: string, password: string): Promise<Result<AuthUser, AuthFailure>>;
  signUp(email: string, password: string): Promise<Result<SignUpOutcome, AuthFailure>>;
  signOut(): Promise<Result<null, AuthFailure>>;
  /** The current access token, for the live server's session.start. Null when signed out. */
  accessToken(): Promise<string | null>;
}

const MESSAGES: Record<AuthErrorKind, string> = {
  "invalid-credentials": "Incorrect email or password. Please try again.",
  "email-taken": "An account with that email already exists. Try signing in instead.",
  "weak-password": "That password is too weak. Use at least 8 characters.",
  "email-not-confirmed": "Confirm your email first: open the link we sent you, then sign in.",
  "rate-limited": "Too many attempts. Wait a minute, then try again.",
  network: "Can't reach the sign-in service. Check your connection and try again.",
  unknown: "Something went wrong. Please try again.",
};

export function authFailure(kind: AuthErrorKind): AuthFailure {
  return { kind, message: MESSAGES[kind] };
}

/** Maps a Supabase Auth error to one of our kinds, by its stable `code` where there is one. */
export function classifyAuthError(error: Pick<AuthError, "code" | "status" | "name">): AuthErrorKind {
  switch (error.code) {
    case "invalid_credentials":
      return "invalid-credentials";
    case "user_already_exists":
    case "email_exists":
      return "email-taken";
    case "weak_password":
      return "weak-password";
    case "email_not_confirmed":
      return "email-not-confirmed";
    case "over_request_rate_limit":
    case "over_email_send_rate_limit":
      return "rate-limited";
  }
  if (error.name === "AuthRetryableFetchError" || error.status === 0) return "network";
  if (error.status === 429) return "rate-limited";
  return "unknown";
}

function toUser(user: User | null | undefined): AuthUser | null {
  return user ? { id: user.id, email: user.email ?? null } : null;
}

export type SupabaseAuth = Pick<
  SupabaseClient["auth"],
  "getSession" | "onAuthStateChange" | "signInWithPassword" | "signUp" | "signOut"
>;

export function createSupabaseAuthClient(auth: SupabaseAuth): AuthClient {
  return {
    async currentUser() {
      const { data } = await auth.getSession();
      return toUser(data.session?.user);
    },

    onChange(listener) {
      const { data } = auth.onAuthStateChange((_event, session: Session | null) => listener(toUser(session?.user)));
      return () => data.subscription.unsubscribe();
    },

    async signIn(email, password) {
      const { data, error } = await auth.signInWithPassword({ email, password });
      if (error) return err(authFailure(classifyAuthError(error)));
      const user = toUser(data.user);
      return user ? ok(user) : err(authFailure("unknown"));
    },

    async signUp(email, password) {
      const { data, error } = await auth.signUp({ email, password });
      if (error) return err(authFailure(classifyAuthError(error)));
      // With email confirmation on, Supabase doesn't reveal that an email is taken:
      // it returns a placeholder user with no identities instead of an error.
      if (data.user?.identities?.length === 0) return err(authFailure("email-taken"));
      const user = toUser(data.session?.user);
      return ok(user ? { kind: "signed-in", user } : { kind: "confirm-email" });
    },

    async signOut() {
      const { error } = await auth.signOut();
      return error ? err(authFailure(classifyAuthError(error))) : ok(null);
    },

    async accessToken() {
      const { data } = await auth.getSession();
      return data.session?.access_token ?? null;
    },
  };
}
