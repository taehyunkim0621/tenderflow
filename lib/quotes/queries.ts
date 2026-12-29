import { createClient } from "@/lib/supabase/server";
import type { Quote, QuoteStatus } from "@/types/quote";

type QuoteRow = {
  id: string;
  organisation_id: string;
  trade_package_id: string;
  status: QuoteStatus;
  amount: number | null;
  notes: string | null;
  submitted_at: string | null;
  confirmed_at: string | null;
  created_at: string;
  updated_at: string;
  quote_attachments: { id: string; file_name: string; size_bytes: number; uploaded_at: string }[];
};

// The organisation's quotes for the given packages, newest first, grouped by package id.
// Row level security also limits this to the signed-in organisation's own quotes.
export async function getQuotesByPackage(
  organisationId: string,
  tradePackageIds: string[],
): Promise<Map<string, Quote[]>> {
  const byPackage = new Map<string, Quote[]>();
  if (tradePackageIds.length === 0) return byPackage; // nothing to ask the database

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("quotes")
    .select("id, organisation_id, trade_package_id, status, amount, notes, submitted_at, confirmed_at, created_at, updated_at, quote_attachments ( id, file_name, size_bytes, uploaded_at )")
    .eq("organisation_id", organisationId)
    .in("trade_package_id", tradePackageIds)
    .order("created_at", { ascending: false })
    .overrideTypes<QuoteRow[], { merge: false }>();

  if (error) throw new Error(`Could not load your quotes: ${error.message}`);

  for (const row of data ?? []) {
    const quote: Quote = {
      id: row.id,
      organisationId: row.organisation_id,
      tradePackageId: row.trade_package_id,
      status: row.status,
      // The database stores "nothing" as null; our type leaves the field out.
      amount: row.amount ?? undefined,
      notes: row.notes ?? undefined,
      attachments: row.quote_attachments
        .sort((a, b) => a.uploaded_at.localeCompare(b.uploaded_at))
        .map((file) => ({ id: file.id, fileName: file.file_name, sizeBytes: file.size_bytes })),
      submittedAt: row.submitted_at ?? undefined,
      confirmedAt: row.confirmed_at ?? undefined,
      createdAt: row.created_at,
      updatedAt: row.updated_at, // kept as the exact text, to the microsecond
    };
    byPackage.set(row.trade_package_id, [...(byPackage.get(row.trade_package_id) ?? []), quote]);
  }
  return byPackage;
}
