import { addendaAfterQuote } from "@/lib/addenda";
import { currentQuote } from "@/lib/quotes/current";
import type { ReceivedQuote } from "@/lib/quotes/received";
import { createClient } from "@/lib/supabase/server";
import type { Addendum } from "@/types/addendum";

// The quote a head contractor is pricing into their bid for one package.
export type QuoteSelection = {
  packageId: string;
  quoteId: string;
  amount?: number; // typed by us, only when the quote has none
  reason?: string;
};

// Row level security returns only the caller's own company's selections.
export async function getSelections(tenderId: string): Promise<QuoteSelection[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("quote_selections")
    // "!inner" keeps only rows whose package matches the filter below.
    .select("trade_package_id, quote_id, amount, reason, trade_packages!inner ( tender_id )")
    .eq("trade_packages.tender_id", tenderId);
  if (error) throw new Error(`Could not load your selections: ${error.message}`);

  return data.map((row) => ({
    packageId: row.trade_package_id,
    quoteId: row.quote_id,
    amount: row.amount ?? undefined,
    reason: row.reason ?? undefined,
  }));
}

// A selection together with what has happened to its quote since. Nothing here is stored:
// it is worked out each time the page loads.
export function describeSelection(
  selection: QuoteSelection,
  packageQuotes: ReceivedQuote[],
  addenda: Addendum[],
) {
  const quote = packageQuotes.find((q) => q.id === selection.quoteId);
  if (!quote) return undefined;
  const newest = currentQuote(packageQuotes.filter((q) => q.organisationId === quote.organisationId));
  const withdrawn = quote.status === "WITHDRAWN";
  return {
    quote,
    reason: selection.reason,
    // A withdrawn price is no longer offered, so it has no place in a total.
    price: withdrawn ? undefined : (quote.amount ?? selection.amount),
    withdrawn,
    replaced: !withdrawn && newest !== undefined && newest.id !== quote.id,
    missedAddenda: withdrawn ? [] : addendaAfterQuote(addenda, selection.packageId, quote),
  };
}
