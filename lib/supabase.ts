import type { Database } from "./database.types";
// lib/supabase.ts
import { createClient } from "@supabase/supabase-js";

// Anon key — read-only via RLS. Safe to use in server components.
export const supabase = createClient<Database>(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
);
