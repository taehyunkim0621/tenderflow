import { NextResponse, type NextRequest } from "next/server";
import { safeNextPath } from "@/lib/auth/next-path";
import { createClient } from "@/lib/supabase/server";

// A "route handler": an address that runs code and answers, with no page of its own.
// Google sign-in ends here with a one-time "code", which we swap for a session cookie.
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    // "/home" picks the right start page, or /no-company for a new person.
    if (!error) {
      return NextResponse.redirect(new URL(safeNextPath(searchParams.get("next")) ?? "/home", origin));
    }
    console.error("Google sign-in failed:", error.code, error.message);
  }
  // No code: the person pressed "Cancel" at Google, or the link is not real.
  return NextResponse.redirect(new URL("/login?error=google", origin));
}
