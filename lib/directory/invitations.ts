import { createClient } from "@/lib/supabase/server";
import { getTeamMembers } from "@/lib/team/queries";

export type SentInvitation = {
  packageId: string;
  organisationId: string;
  companyName: string;
  invitedAt: string;
  invitedBy?: string; // a colleague's email; missing if not recorded or they have left
  cancelledAt?: string;
};

// The invitations sent for one of the head contractor's own tenders.
export async function getSentInvitations(tenderId: string): Promise<SentInvitation[]> {
  const supabase = await createClient();
  const [{ data, error }, team] = await Promise.all([
    supabase.rpc("list_package_invitations", { p_tender_id: tenderId }),
    getTeamMembers(),
  ]);
  if (error) throw new Error(`Could not load invitations: ${error.message}`);

  const rows = (data ?? []) as {
    trade_package_id: string;
    organisation_id: string;
    company_name: string;
    invited_at: string;
    invited_by_user_id: string | null;
    cancelled_at: string | null;
  }[];
  return rows.map((row) => ({
    packageId: row.trade_package_id,
    organisationId: row.organisation_id,
    companyName: row.company_name,
    invitedAt: row.invited_at,
    invitedBy: team.find((member) => member.userId === row.invited_by_user_id)?.email,
    cancelledAt: row.cancelled_at ?? undefined,
  }));
}
