// DB-14 (TEC-39): delete the signed-in user's account.
//
// The browser can't delete its own auth.users row, so this function does it
// with the secret (service_role) key. Deleting the auth user cascades through
// every table: profiles → classes → lecture_sessions → detection_events,
// visuals, lecture_notes, usage_ledger. Nothing else is stored (no audio,
// no transcripts), so there are no files to clean up.
//
// Front end: supabase.functions.invoke('delete-account', { body: { confirm: true } })
//
// Assumptions (see design doc): hard delete, no grace period; the caller only
// needs a valid session, not a fresh login.

import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders: Record<string, string> = {
  // TODO before launch: restrict to the app's origin instead of "*".
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: Record<string, unknown>, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

// Newer projects expose secret keys as a JSON dictionary; older and local
// setups expose the legacy service_role key. Either works here.
function readSecretKey(): string | undefined {
  const keys = Deno.env.get("SUPABASE_SECRET_KEYS");
  if (keys) {
    try {
      const parsed: unknown = JSON.parse(keys);
      if (typeof parsed === "object" && parsed !== null) {
        const value = (parsed as Record<string, unknown>)["default"];
        if (typeof value === "string") return value;
      }
    } catch {
      console.error(JSON.stringify({ event: "secret_keys_unparseable" }));
    }
  }
  return Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
}

async function readConfirm(req: Request): Promise<boolean> {
  try {
    const body: unknown = await req.json();
    return typeof body === "object" && body !== null &&
      (body as Record<string, unknown>)["confirm"] === true;
  } catch {
    return false;
  }
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const token = req.headers.get("Authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return json({ error: "unauthorized" }, 401);

  // Guard against accidental calls: the client must send { "confirm": true }.
  if (!(await readConfirm(req))) return json({ error: "confirmation_required" }, 400);

  const url = Deno.env.get("SUPABASE_URL");
  const secretKey = readSecretKey();
  if (!url || !secretKey) {
    console.error(JSON.stringify({ event: "delete_account_misconfigured" }));
    return json({ error: "server_misconfigured" }, 500);
  }

  const admin = createClient(url, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Identify the caller from their access token (checked by Supabase Auth).
  const { data, error } = await admin.auth.getUser(token);
  if (error || !data.user) return json({ error: "unauthorized" }, 401);
  const userId = data.user.id;

  const { error: deleteError } = await admin.auth.admin.deleteUser(userId);
  if (deleteError) {
    // Log ids and status only, never user content (CLAUDE.md).
    console.error(JSON.stringify({ event: "delete_account_failed", userId, status: deleteError.status }));
    return json({ error: "delete_failed" }, 500);
  }

  console.log(JSON.stringify({ event: "account_deleted", userId }));
  return json({ deleted: true }, 200);
});
