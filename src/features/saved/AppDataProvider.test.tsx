import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { AuthProvider } from "../auth";
import type { AuthClient, AuthUser } from "../auth";
import type { AppSupabaseClient } from "../db/client";
import { ok } from "../pipeline/result";
import { AppDataProvider } from "./AppDataProvider";
import { deviceData, useData, type AppData } from "./dataContext";

afterEach(cleanup);

function fakeAuth(user: AuthUser | null): AuthClient {
  return {
    currentUser: async () => user,
    onChange: () => () => {},
    signIn: async () => ok({ id: "u", email: null }),
    signUp: async () => ok({ kind: "confirm-email" as const }),
    signOut: async () => ok(null),
    accessToken: async () => (user ? "token-1" : null),
  };
}

/** Only the auth calls AppDataProvider makes; the stores aren't exercised here. */
function fakeDb(token: string): AppSupabaseClient {
  const auth = {
    getSession: async () => ({ data: { session: { access_token: token } } }),
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
  };
  return { auth } as unknown as AppSupabaseClient;
}

function Probe() {
  const data = useData();
  const creds = data.credentials("class-1");
  return (
    <p>
      {data === deviceData ? "device" : "account"} {creds ? `${creds.token} ${creds.classId}` : "no-login"}
    </p>
  );
}

function renderWith(user: AuthUser | null, db: AppSupabaseClient | null) {
  return render(
    <AuthProvider client={fakeAuth(user)}>
      <AppDataProvider db={db}>
        <Probe />
      </AppDataProvider>
    </AuthProvider>,
  );
}

describe("AppDataProvider", () => {
  it("uses this browser's storage when signed out", async () => {
    renderWith(null, fakeDb("t"));
    await waitFor(() => expect(screen.getByText("device no-login")).toBeTruthy());
  });

  it("uses this browser's storage when Supabase isn't set up", async () => {
    renderWith({ id: "user-1", email: null }, null);
    await waitFor(() => expect(screen.getByText("device no-login")).toBeTruthy());
  });

  it("uses the student's account once signed in, and hands their token to the live server", async () => {
    let seen: AppData = deviceData;
    function Capture() {
      seen = useData();
      return null;
    }
    render(
      <AuthProvider client={fakeAuth({ id: "user-1", email: "a@b.c" })}>
        <AppDataProvider db={fakeDb("token-1")}>
          <Capture />
        </AppDataProvider>
      </AuthProvider>,
    );
    // The socket asks for credentials when it connects, so read them the same way.
    await waitFor(() => expect(seen.credentials("class-1")).toEqual({ token: "token-1", classId: "class-1" }));
    expect(seen).not.toBe(deviceData);
  });
});
