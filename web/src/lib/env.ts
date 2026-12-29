/**
 * The two public values the web app needs (section 10.2).
 * The secret key is never read here: it belongs to the setup script and Edge
 * Functions only, and must never reach the browser bundle.
 *
 * These must be read as literal `process.env.NEXT_PUBLIC_...` expressions.
 * Next.js replaces them with their values at build time by matching the text,
 * so a dynamic lookup like process.env[name] is left alone and comes back
 * undefined in the browser.
 */
const URL_VALUE = process.env.NEXT_PUBLIC_SUPABASE_URL;

// Supabase renamed the browser key: older projects show "anon key", newer ones
// "publishable key". Either variable name works here; the value is the same thing.
const KEY_VALUE =
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

function read(name: string, value: string | undefined): string {
  if (!value || value.includes("xxxx") || value.startsWith("your-")) {
    throw new Error(
      `${name} is not set. Copy .env.local.example to .env.local and fill in the values from ` +
        `your Supabase project (Project Settings, API).`,
    );
  }
  return value;
}

export function supabaseUrl() {
  return read("NEXT_PUBLIC_SUPABASE_URL", URL_VALUE);
}

export function supabaseAnonKey() {
  return read("NEXT_PUBLIC_SUPABASE_ANON_KEY", KEY_VALUE);
}

/** True when both values look usable, so callers can fail softly. */
export function isSupabaseConfigured(): boolean {
  try {
    supabaseUrl();
    supabaseAnonKey();
    return true;
  } catch {
    return false;
  }
}
