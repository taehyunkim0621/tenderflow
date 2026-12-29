import { createClient } from "@/lib/supabase/server";

// What the signed-in subcontractor's company has been told about packages it quoted on.
// The database function returns only their own results: never another company's name or
// price. No entry for a package means there is nothing to tell yet.

export type Outcome =
  | "AWAITING_ACCEPTANCE"
  | "AWARDED"
  | "DECLINED"
  | "AWARD_WITHDRAWN"
  | "NOT_SELECTED"
  | "TENDER_LOST";

export type PackageResultInfo = {
  outcome: Outcome;
  awardId?: string;
  amount?: number; // excluding GST
};

export const outcomeLabels: Record<Outcome, string> = {
  AWAITING_ACCEPTANCE: "Accept or decline",
  AWARDED: "Awarded",
  DECLINED: "Declined",
  AWARD_WITHDRAWN: "Award withdrawn",
  NOT_SELECTED: "Not selected",
  TENDER_LOST: "Builder's tender was unsuccessful",
};

// A Map from package id to result, so a page can look each package up.
export async function getMyResults(): Promise<Map<string, PackageResultInfo>> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("list_my_results");
  if (error) throw new Error(`Could not load your results: ${error.message}`);

  const rows = (data ?? []) as {
    trade_package_id: string;
    outcome: Outcome;
    award_id: string | null;
    amount: number | null;
  }[];
  return new Map(
    rows.map((row) => [
      row.trade_package_id,
      { outcome: row.outcome, awardId: row.award_id ?? undefined, amount: row.amount ?? undefined },
    ]),
  );
}
