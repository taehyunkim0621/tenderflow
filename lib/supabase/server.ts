import { createServerClient } from "@supabase/ssr";
import { io } from "next/cache";
import { cookies } from "next/headers";
import { supabasePublishableKey, supabaseUrl } from "@/lib/supabase/env";

// Supabase client for code running ON THE SERVER: Server Components,
// Server Actions and Route Handlers. It reads the visitor's session from the
// request cookies, and writes new ones when the session changes (login, logout).
//
// Create a NEW client for each request; never keep one in a module-level variable,
// or one visitor's session could leak into another's request.
export async function createClient() {
  // The Supabase library reads the clock while loading the session. Next.js
  // needs to be told this happens per request, not while pre-building the page.
  await io();
  const cookieStore = await cookies();

  return createServerClient(supabaseUrl, supabasePublishableKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options),
          );
        } catch {
          // A Server Component is not allowed to set cookies. That is fine:
          // proxy.ts refreshes the session before the page renders.
        }
      },
    },
  });
}
