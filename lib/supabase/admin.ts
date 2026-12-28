import "server-only"; // the build fails if browser code ever imports this

import { createClient } from "@supabase/supabase-js";
import { supabaseUrl } from "@/lib/supabase/env";

// A connection with the SECRET key. It skips row level security, so use it only for things
// a user must not be able to do themselves, after checking who the user is.
export function createAdminClient() {
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!key) throw new Error("Missing environment variable SUPABASE_SECRET_KEY. Add it to .env.local.");
  return createClient(supabaseUrl, key, { auth: { persistSession: false } });
}
