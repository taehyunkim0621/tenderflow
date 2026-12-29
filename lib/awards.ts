import { createClient } from "@/lib/supabase/server";

// Whether the head contractor won a tender, and who they awarded its packages to.
// For head contractors only: row level security returns nothing to anyone else.

export type TenderResult = {
  result: "WON" | "LOST";
  recordedAt: string;
  notifiedAt?: string; // when "Tell them" was pressed
};

export type AwardStatus = "AWAITING_ACCEPTANCE" | "AWARDED" | "DECLINED" | "WITHDRAWN";

export type Award = {
  id: string;
  packageId: string;
  quoteId: string;
  amount: number; // excluding GST
  status: AwardStatus;
  privateReason?: string;
  awardedAt: string;
  respondedAt?: string;
  withdrawnAt?: string;
};

// "Live" = still standing. The database allows one of these per package.
export const isLiveAward = (award: Award) =>
  award.status === "AWAITING_ACCEPTANCE" || award.status === "AWARDED";

export async function getTenderResult(tenderId: string): Promise<TenderResult | undefined> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("tender_results")
    .select("result, recorded_at, notified_at")
    .eq("tender_id", tenderId)
    .maybeSingle(); // no row is normal: nothing recorded yet
  if (error) throw new Error(`Could not load the result: ${error.message}`);

  return data
    ? { result: data.result, recordedAt: data.recorded_at, notifiedAt: data.notified_at ?? undefined }
    : undefined;
}

// Every award on the tender, newest first, including declined and withdrawn ones.
export async function getAwards(tenderId: string): Promise<Award[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("awards")
    .select(
      "id, trade_package_id, quote_id, amount, status, private_reason, awarded_at, responded_at, withdrawn_at, trade_packages!inner ( tender_id )",
    )
    .eq("trade_packages.tender_id", tenderId)
    .order("awarded_at", { ascending: false });
  if (error) throw new Error(`Could not load awards: ${error.message}`);

  return data.map((row) => ({
    id: row.id,
    packageId: row.trade_package_id,
    quoteId: row.quote_id,
    amount: row.amount,
    status: row.status,
    privateReason: row.private_reason ?? undefined,
    awardedAt: row.awarded_at,
    respondedAt: row.responded_at ?? undefined,
    withdrawnAt: row.withdrawn_at ?? undefined,
  }));
}
