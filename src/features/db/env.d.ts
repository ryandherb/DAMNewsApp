// Types for the Supabase variables Vite exposes to the browser (see .env.example).
// Only public values belong here: anything prefixed VITE_ ships in the client bundle.
interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL?: string;
  readonly VITE_SUPABASE_ANON_KEY?: string;
}
