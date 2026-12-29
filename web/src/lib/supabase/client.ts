"use client";

import { createBrowserClient } from "@supabase/ssr";
import { supabaseAnonKey, supabaseUrl } from "@/lib/env";

/** Browser Supabase client. Uses the anon key, so Row Level Security applies. */
export function createClient() {
  return createBrowserClient(supabaseUrl(), supabaseAnonKey());
}
