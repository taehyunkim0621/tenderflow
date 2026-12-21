import { createBrowserClient } from "@supabase/ssr";
import { supabasePublishableKey, supabaseUrl } from "@/lib/supabase/env";

// Supabase client for code running IN THE BROWSER (client components).
// Nothing uses it yet: our forms talk to Server Actions instead, so the
// password goes to our server first. It is here for later client-side needs.
export function createClient() {
  return createBrowserClient(supabaseUrl, supabasePublishableKey);
}
