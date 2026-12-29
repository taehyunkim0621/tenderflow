import { createClient } from "@/lib/supabase/server";
import type { QuoteAttachment, QuoteStatus } from "@/types/quote";

// A quote as the head contractor sees it: no notes, never a draft.
export type ReceivedQuote = {
  id: string;
  packageId: string;
  organisationId: string;
  companyName: string;
  status: QuoteStatus;
  amount?: number; // excluding GST
  submittedAt: string;
  withdrawnAt?: string;
  confirmedAt?: string;
  attachments: QuoteAttachment[];
};

// Quotes received for one of the head contractor's own tenders, newest first.
export async function getReceivedQuotes(tenderId: string): Promise<ReceivedQuote[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("list_package_quotes", { p_tender_id: tenderId });
  if (error) throw new Error(`Could not load quotes: ${error.message}`);

  const rows = (data ?? []) as {
    trade_package_id: string;
    organisation_id: string;
    company_name: string;
    quote_id: string;
    status: QuoteStatus;
    amount: number | null;
    submitted_at: string;
    withdrawn_at: string | null;
    confirmed_at: string | null;
    attachments: QuoteAttachment[];
  }[];
  return rows.map((row) => ({
    id: row.quote_id,
    packageId: row.trade_package_id,
    organisationId: row.organisation_id,
    companyName: row.company_name,
    status: row.status,
    amount: row.amount ?? undefined,
    submittedAt: row.submitted_at,
    withdrawnAt: row.withdrawn_at ?? undefined,
    attachments: row.attachments,
    confirmedAt: row.confirmed_at ?? undefined,
  }));
}
