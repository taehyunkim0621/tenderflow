import { createClient } from "@/lib/supabase/server";
import type { NotQuotingReason, PackageTrackingStatus } from "@/types/package-tracking";

export type PackageResponse = {
  packageId: string;
  organisationId: string;
  companyName: string;
  status?: PackageTrackingStatus; // missing = invited, no response yet
  invited: boolean;
  statusChangedAt?: string;
  notQuotingReason?: NotQuotingReason;
  email?: string; // only for companies listed in the directory
  phone?: string;
};

// Who was invited or has responded, for one of the head contractor's own published tenders.
export async function getPackageResponses(tenderId: string): Promise<PackageResponse[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("list_package_responses", { p_tender_id: tenderId });
  if (error) throw new Error(`Could not load responses: ${error.message}`);

  const rows = (data ?? []) as {
    trade_package_id: string;
    organisation_id: string;
    company_name: string;
    status: PackageTrackingStatus | null;
    invited: boolean;
    status_changed_at: string | null;
    not_quoting_reason: NotQuotingReason | null;
    email: string | null;
    phone: string | null;
  }[];
  return rows.map((row) => ({
    packageId: row.trade_package_id,
    organisationId: row.organisation_id,
    companyName: row.company_name,
    status: row.status ?? undefined,
    invited: row.invited,
    statusChangedAt: row.status_changed_at ?? undefined,
    notQuotingReason: row.not_quoting_reason ?? undefined,
    email: row.email ?? undefined,
    phone: row.phone ?? undefined,
  }));
}
