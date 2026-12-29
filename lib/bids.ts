import { createClient } from "@/lib/supabase/server";

export type OtherCost = { id: string; description: string; amount: number; updatedAt: string };

export type Bid = {
  marginPercent?: number; // added to the total cost; missing = not decided
  inclusions: string;
  exclusions: string;
  notes: string; // internal
  savedAt?: string; // the form sends this back, so a stale save is refused
  otherCosts: OtherCost[];
};

// Row level security returns only the caller's own company's bid.
export async function getBid(tenderId: string): Promise<Bid> {
  const supabase = await createClient();
  const [bid, costs] = await Promise.all([
    supabase
      .from("bids")
      .select("margin_percent, inclusions, exclusions, notes, saved_at")
      .eq("tender_id", tenderId)
      .maybeSingle(),
    supabase
      .from("bid_other_costs")
      .select("id, description, amount, updated_at")
      .eq("tender_id", tenderId)
      .order("created_at"),
  ]);
  const failed = bid.error ?? costs.error;
  if (failed) throw new Error(`Could not load your bid: ${failed.message}`);

  return {
    marginPercent: bid.data?.margin_percent ?? undefined,
    inclusions: bid.data?.inclusions ?? "",
    exclusions: bid.data?.exclusions ?? "",
    notes: bid.data?.notes ?? "",
    savedAt: bid.data?.saved_at ?? undefined,
    otherCosts: costs.data!.map((row) => ({
      id: row.id,
      description: row.description,
      amount: row.amount,
      updatedAt: row.updated_at,
    })),
  };
}
