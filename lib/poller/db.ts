import type { Database } from "../database.types";
// lib/poller/db.ts
import { createClient } from "@supabase/supabase-js";

// Reuse the public URL (same value); only the service-role key is separate.
const url = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key)
  throw new Error("Missing Supabase URL or SUPABASE_SERVICE_ROLE_KEY");

// service_role bypasses RLS — this client can WRITE. It only ever runs
// server-side (in /api/poll or the local scripts), never in the browser.
export const db = createClient<Database>(url, key, { auth: { persistSession: false } });
