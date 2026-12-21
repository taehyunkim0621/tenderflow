// Reads the two public Supabase settings from .env.local.
// If one is missing we stop with a clear message instead of failing later
// with a confusing error.
function required(name: string, value: string | undefined): string {
  if (!value) {
    throw new Error(`Missing environment variable ${name}. Add it to .env.local.`);
  }
  return value;
}

// These must be written as process.env.NEXT_PUBLIC_... exactly, because Next.js
// swaps them for their values at build time, but only when written that way.
export const supabaseUrl = required(
  "NEXT_PUBLIC_SUPABASE_URL",
  process.env.NEXT_PUBLIC_SUPABASE_URL,
);
export const supabasePublishableKey = required(
  "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
);
