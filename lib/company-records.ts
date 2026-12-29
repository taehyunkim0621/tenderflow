import { createClient } from "@/lib/supabase/server";
import { isUuid } from "@/lib/uuid";
import type { PackageTrackingStatus } from "@/types/package-tracking";
import type { AustralianState } from "@/types/project";
import type { Trade } from "@/types/trade-package";

// A head contractor's records on subcontractors. The database functions refuse anyone else,
// and only ever return the caller's own company's history, rating and notes.

export type MySubcontractor = {
  organisationId: string;
  name: string;
  trades: Trade[];
  states: AustralianState[];
  rating?: number; // average over rated awards
  rated: number; // how many awards are rated
  packages: number; // packages they were invited to or responded on
  awards: number; // accepted awards
};

// Every company we have dealt with, by name.
export async function getMySubcontractors(): Promise<MySubcontractor[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("list_my_subcontractors");
  if (error) throw new Error(`Could not load your subcontractors: ${error.message}`);

  const rows = (data ?? []) as {
    organisation_id: string;
    name: string;
    trades: Trade[];
    states: AustralianState[];
    rating: number | null;
    rated: number;
    packages: number;
    awards: number;
  }[];
  return rows.map((row) => ({
    organisationId: row.organisation_id,
    name: row.name,
    trades: row.trades,
    states: row.states,
    rating: row.rating ?? undefined,
    rated: row.rated,
    packages: row.packages,
    awards: row.awards,
  }));
}

export type CompanyRecord = {
  name: string;
  trades: Trade[];
  states: AustralianState[];
  description?: string;
  email?: string;
  phone?: string;
  rating?: number; // average over rated awards
  rated: number; // how many awards are rated
};

// undefined = no page for this company (the caller shows "not found").
export async function getCompanyRecord(organisationId: string): Promise<CompanyRecord | undefined> {
  if (!isUuid(organisationId)) return undefined;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_company_record", { p_company: organisationId });
  // P0001 = the function itself said no.
  if (error?.code === "P0001") return undefined;
  if (error) throw new Error(`Could not load the company: ${error.message}`);

  const [row] = (data ?? []) as {
    name: string;
    trades: Trade[];
    states: AustralianState[];
    description: string | null;
    email: string | null;
    phone: string | null;
    rating: number | null;
    rated: number;
  }[];
  return row && {
    name: row.name,
    trades: row.trades,
    states: row.states,
    description: row.description ?? undefined,
    email: row.email ?? undefined,
    phone: row.phone ?? undefined,
    rating: row.rating ?? undefined,
    rated: row.rated,
  };
}

export type HistoryResult =
  | "AWARDED"
  | "AWAITING_ACCEPTANCE"
  | "DECLINED"
  | "WITHDRAWN"
  | "NOT_SELECTED";

export type HistoryEntry = {
  tenderId: string;
  projectName: string;
  packageId: string;
  packageName: string;
  status?: PackageTrackingStatus; // missing = invited, no response
  quoted: boolean; // they have a current quote
  amount?: number; // excluding GST; missing for a files-only quote
  result?: HistoryResult;
  awardId?: string; // set for an accepted award, which can be rated
  rating?: number; // ours, 1 to 5
  review?: string;
  reviewedAt?: string; // set whenever there is a rating
  reviewedBy?: string; // a colleague's email
};

// "3.5 of 5 from 2 packages"
export const scoreText = (rating: number, rated: number) =>
  `${rating} of 5 from ${rated} ${rated === 1 ? "package" : "packages"}`;

// One entry per package, newest first.
export async function getCompanyHistory(organisationId: string): Promise<HistoryEntry[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("list_company_history", { p_company: organisationId });
  if (error) throw new Error(`Could not load the history: ${error.message}`);

  const rows = (data ?? []) as {
    tender_id: string;
    project_name: string;
    trade_package_id: string;
    package_name: string;
    status: PackageTrackingStatus | null;
    quoted: boolean;
    amount: number | null;
    result: HistoryResult | null;
    award_id: string | null;
    rating: number | null;
    review: string | null;
    reviewed_at: string | null;
    reviewed_by: string | null;
  }[];
  return rows.map((row) => ({
    tenderId: row.tender_id,
    projectName: row.project_name,
    packageId: row.trade_package_id,
    packageName: row.package_name,
    status: row.status ?? undefined,
    quoted: row.quoted,
    amount: row.amount ?? undefined,
    result: row.result ?? undefined,
    awardId: row.award_id ?? undefined,
    rating: row.rating ?? undefined,
    review: row.review ?? undefined,
    reviewedAt: row.reviewed_at ?? undefined,
    reviewedBy: row.reviewed_by ?? undefined,
  }));
}

export type CompanyNote = {
  id: string;
  body: string;
  author?: string; // missing if they have left
  createdAt: string;
  canDelete: boolean; // the author, or an admin
};

// Our notes about one company, newest first.
export async function getCompanyNotes(organisationId: string): Promise<CompanyNote[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("list_company_notes", { p_company: organisationId });
  if (error) throw new Error(`Could not load your notes: ${error.message}`);

  const rows = (data ?? []) as {
    id: string;
    body: string;
    author: string | null;
    created_at: string;
    can_delete: boolean;
  }[];
  return rows.map((row) => ({
    id: row.id,
    body: row.body,
    author: row.author ?? undefined,
    createdAt: row.created_at,
    canDelete: row.can_delete,
  }));
}
