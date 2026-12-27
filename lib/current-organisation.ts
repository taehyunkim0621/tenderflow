import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { Organisation, OrganisationType } from "@/types/organisation";
import type { TeamRole } from "@/types/team";

// The signed-in user's company, plus their role in it.
export type CurrentOrganisation = Organisation & { role: TeamRole };

// Who is using the app, and which kind of company do they work for?
//
//   session cookie -> user id -> the user's row in public.users -> their organisation
//
// These are the real access checks. proxy.ts also redirects visitors who aren't logged in,
// but that is only a fast early exit: every page, route and Server Action that needs a
// company goes through one of these functions, so it fails closed on its own.

// The first page for each kind of company.
const HOME_PATHS = {
  SUBCONTRACTOR: "/tenders",
  HEAD_CONTRACTOR: "/builder",
} as const satisfies Record<OrganisationType, string>;

export function homePathFor(type: OrganisationType) {
  return HOME_PATHS[type];
}

// The signed-in user's company, or why there isn't one. Never redirects, so the header can
// use it. cache() = however many parts of one page ask, the database is queried once.
export const findCurrentOrganisation = cache(
  async (): Promise<CurrentOrganisation | "signed-out" | "no-company"> => {
    const supabase = await createClient();

    // getClaims() checks the token's signature (it does not just trust the cookie).
    const { data } = await supabase.auth.getClaims();
    if (!data) return "signed-out";

    // This query runs WITH the visitor's token, so row level security also limits it to
    // their own row. "organisations ( ... )" fetches the linked company in the same request.
    const { data: profile, error } = await supabase
      .from("users")
      .select("role, organisations ( id, name, type )")
      .eq("id", data.claims.sub)
      .maybeSingle();
    if (error) throw new Error(`Could not load your account: ${error.message}`);

    // A linked row can come back as an object or a one-item list, so accept both.
    const linked = profile?.organisations;
    const organisation = Array.isArray(linked) ? linked[0] : linked;
    // The signup trigger creates the users row, so a missing one means an admin removed them.
    if (!profile || !organisation) return "no-company";
    return { ...(organisation as Organisation), role: profile.role as TeamRole };
  },
);

// Any signed-in member of a company.
export async function getCurrentOrganisation(): Promise<CurrentOrganisation> {
  const organisation = await findCurrentOrganisation();
  // redirect() throws, so nothing after it runs.
  if (organisation === "signed-out") redirect("/login");
  if (organisation === "no-company") redirect("/no-company");
  return organisation;
}

// For subcontractor pages and actions. Anyone else is sent to their own first page.
export async function getCurrentSubcontractorId(): Promise<string> {
  const organisation = await getCurrentOrganisation();
  if (organisation.type !== "SUBCONTRACTOR") redirect(homePathFor(organisation.type));
  return organisation.id;
}

// The same, for head contractor pages.
export async function getCurrentHeadContractor(): Promise<CurrentOrganisation> {
  const organisation = await getCurrentOrganisation();
  if (organisation.type !== "HEAD_CONTRACTOR") redirect(homePathFor(organisation.type));
  return organisation;
}
