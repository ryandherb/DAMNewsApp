import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import Auth from "../../pages/Auth";
import { err, ok } from "../pipeline/result";
import { AuthProvider } from "./AuthProvider";
import {
  authFailure,
  classifyAuthError,
  createSupabaseAuthClient,
  type AuthClient,
  type AuthUser,
  type SupabaseAuth,
} from "./authClient";
import { RequireAuth } from "./components/RequireAuth";

afterEach(cleanup);

/** In-memory AuthClient. Signs in anyone unless a test overrides a method. */
function fakeClient(overrides: Partial<AuthClient> = {}, initialUser: AuthUser | null = null): AuthClient {
  let user = initialUser;
  const listeners = new Set<(u: AuthUser | null) => void>();
  const setUser = (next: AuthUser | null) => {
    user = next;
    listeners.forEach((listener) => listener(next));
  };
  return {
    currentUser: async () => user,
    onChange: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    signIn: async (email) => {
      const signedIn = { id: "user-1", email };
      setUser(signedIn);
      return ok(signedIn);
    },
    signUp: async () => ok({ kind: "confirm-email" as const }),
    signOut: async () => {
      setUser(null);
      return ok(null);
    },
    accessToken: async () => (user ? "token" : null),
    ...overrides,
  };
}

function renderRoutes(client: AuthClient | null, start: string) {
  return render(
    <AuthProvider client={client}>
      <MemoryRouter initialEntries={[start]}>
        <Routes>
          <Route path="/" element={<Auth />} />
          <Route
            path="/dashboard"
            element={
              <RequireAuth>
                <p>Dashboard page</p>
              </RequireAuth>
            }
          />
        </Routes>
      </MemoryRouter>
    </AuthProvider>,
  );
}

function fillAndSubmit(email: string, password: string, submit: string) {
  fireEvent.change(screen.getByLabelText("Email"), { target: { value: email } });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: password } });
  fireEvent.click(screen.getByRole("button", { name: submit }));
}

describe("sign-in page", () => {
  it("signs in and goes to the dashboard", async () => {
    renderRoutes(fakeClient(), "/");
    fillAndSubmit(" Ada@Example.com ", "correct-horse", "Sign in");
    expect(await screen.findByText("Dashboard page")).toBeTruthy();
  });

  it("shows the error for wrong credentials and stays on the page", async () => {
    renderRoutes(fakeClient({ signIn: async () => err(authFailure("invalid-credentials")) }), "/");
    fillAndSubmit("ada@example.com", "wrong-password", "Sign in");
    expect((await screen.findByRole("alert")).textContent).toContain("Incorrect email or password");
    expect(screen.queryByText("Dashboard page")).toBeNull();
  });

  it("asks a new user to confirm their email when sign-up needs it", async () => {
    renderRoutes(fakeClient(), "/");
    fireEvent.click(screen.getByRole("button", { name: "Create an account" }));
    fillAndSubmit("new@example.com", "long-enough-password", "Create account");
    expect((await screen.findByRole("status")).textContent).toContain("confirmation link");
  });

  it("sends a signed-in user straight to the dashboard", async () => {
    renderRoutes(fakeClient({}, { id: "user-1", email: "ada@example.com" }), "/");
    expect(await screen.findByText("Dashboard page")).toBeTruthy();
  });

  it("explains when sign-in isn't configured", () => {
    renderRoutes(null, "/");
    expect(screen.getByRole("alert").textContent).toContain("isn't set up");
  });
});

describe("RequireAuth", () => {
  it("sends a signed-out visitor to the sign-in page", async () => {
    renderRoutes(fakeClient(), "/dashboard");
    expect(await screen.findByRole("button", { name: "Sign in" })).toBeTruthy();
    expect(screen.queryByText("Dashboard page")).toBeNull();
  });

  it("lets the page through with a note when sign-in is off in development", () => {
    renderRoutes(null, "/dashboard");
    expect(screen.getByText("Dashboard page")).toBeTruthy();
    expect(screen.getByText(/Sign-in is off/)).toBeTruthy();
  });
});

describe("Supabase adapter", () => {
  it.each([
    ["invalid_credentials", 400, "invalid-credentials"],
    ["user_already_exists", 422, "email-taken"],
    ["weak_password", 422, "weak-password"],
    ["email_not_confirmed", 400, "email-not-confirmed"],
    ["over_request_rate_limit", 429, "rate-limited"],
    [undefined, 500, "unknown"],
  ] as const)("classifies %s", (code, status, kind) => {
    expect(classifyAuthError({ code, status, name: "AuthApiError" })).toBe(kind);
  });

  it("treats a failed request as a network problem", () => {
    expect(classifyAuthError({ code: undefined, status: 0, name: "AuthRetryableFetchError" })).toBe("network");
  });

  const fakeAuth = (signUpData: unknown): SupabaseAuth =>
    ({
      signUp: async () => ({ data: signUpData, error: null }),
    }) as unknown as SupabaseAuth;

  it("reports a taken email even when Supabase hides it", async () => {
    const client = createSupabaseAuthClient(fakeAuth({ user: { id: "x", identities: [] }, session: null }));
    const result = await client.signUp("taken@example.com", "long-enough-password");
    expect(result).toEqual({ ok: false, error: authFailure("email-taken") });
  });

  it("returns confirm-email when sign-up gives no session", async () => {
    const client = createSupabaseAuthClient(
      fakeAuth({ user: { id: "x", identities: [{ id: "i" }] }, session: null }),
    );
    expect(await client.signUp("new@example.com", "long-enough-password")).toEqual({
      ok: true,
      value: { kind: "confirm-email" },
    });
  });

  it("signs the user in when sign-up returns a session", async () => {
    const user = { id: "x", email: "new@example.com", identities: [{ id: "i" }] };
    const client = createSupabaseAuthClient(fakeAuth({ user, session: { user } }));
    expect(await client.signUp("new@example.com", "long-enough-password")).toEqual({
      ok: true,
      value: { kind: "signed-in", user: { id: "x", email: "new@example.com" } },
    });
  });
});
