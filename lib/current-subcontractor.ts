import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

// Who is using the app? Returns the id of the signed-in user's organisation.
//
//   session cookie -> user id -> the user's row in public.users -> organisation_id
//
// This is the real security check for subcontractor pages. proxy.ts also redirects
// visitors who aren't logged in, but that is only a fast early exit: every page that
// needs the organisation goes through THIS function, so it fails closed on its own.
export async function getCurrentSubcontractorId(): Promise<string> {
  const supabase = await createClient();

  // 1. Who is logged in? getClaims() checks the token's signature (it does not just
  //    trust the cookie). No valid login -> send them to the login page.
  const { data } = await supabase.auth.getClaims();
  if (!data) redirect("/login"); // redirect() throws, so nothing below runs

  const userId = data.claims.sub;

  // 2. Which organisation does that user belong to? This query runs WITH the visitor's
  //    token, so the database's row level security also limits it to their own row.
  //    "organisations ( type )" fetches the linked organisation in the same request.
  const { data: profile, error } = await supabase
    .from("users")
    .select("organisation_id, organisations ( type )")
    .eq("id", userId)
    .maybeSingle();

  if (error) {
    throw new Error(`Could not load your account: ${error.message}`);
  }
  if (!profile || typeof profile.organisation_id !== "string") {
    // The signup trigger creates this row, so a missing one means something is broken.
    throw new Error("Your login has no TenderFlow account attached to it.");
  }

  // 3. These pages are for subcontractors. (A linked row can come back as an
  //    object or a one-item list, so accept both.)
  const organisation = Array.isArray(profile.organisations)
    ? profile.organisations[0]
    : profile.organisations;
  if (organisation?.type !== "SUBCONTRACTOR") {
    throw new Error("This area is for subcontractor accounts.");
  }

  return profile.organisation_id;
}
