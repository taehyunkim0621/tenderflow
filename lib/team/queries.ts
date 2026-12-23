import { createClient } from "@/lib/supabase/server";
import type { PendingInvitation, TeamMember, TeamRole } from "@/types/team";

// Everyone in the signed-in user's company. The database function works out which
// company from the login, so there is nothing to pass in.
export async function getTeamMembers(): Promise<TeamMember[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("list_team_members");
  if (error) throw new Error(`Could not load your team: ${error.message}`);

  const rows = data as { user_id: string; email: string; role: TeamRole; is_you: boolean }[];
  return rows.map((row) => ({
    userId: row.user_id,
    email: row.email,
    role: row.role,
    isYou: row.is_you,
  }));
}

// Unused, uncancelled invites that have not expired. Only admins get any rows back.
export async function getPendingInvitations(): Promise<PendingInvitation[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("organisation_invitations")
    .select("id, email, expires_at")
    .is("accepted_at", null)
    .is("revoked_at", null)
    .gt("expires_at", new Date().toISOString())
    .order("created_at", { ascending: false });
  if (error) throw new Error(`Could not load invites: ${error.message}`);

  return data.map((row) => ({ id: row.id, email: row.email, expiresAt: row.expires_at }));
}

// For the signup page: which company is this link for? undefined = the link does not work.
export async function getInvitationPreview(token: string) {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_organisation_invitation", { p_token: token });
  if (error) throw new Error(`Could not check the invite: ${error.message}`);

  const row = (data as { organisation_name: string; email: string }[])[0];
  return row ? { organisationName: row.organisation_name, email: row.email } : undefined;
}
