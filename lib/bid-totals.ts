import type { Bid } from "@/lib/bids";
import type { ReceivedQuote } from "@/lib/quotes/received";
import { describeSelection, type QuoteSelection } from "@/lib/selections";
import type { Addendum } from "@/types/addendum";

// The one place the bid is added up, so the tender page and both printable pages agree.
// All the arithmetic is in whole cents, so decimals never drift.
export function calculateBid({ packages, quotes, selections, addenda, bid }: {
  packages: { id: string; name: string }[];
  quotes: ReceivedQuote[];
  selections: QuoteSelection[];
  addenda: Addendum[];
  bid: Bid;
}) {
  const rows = packages.map((pkg) => {
    const selection = selections.find((s) => s.packageId === pkg.id);
    const chosen =
      selection &&
      describeSelection(selection, quotes.filter((q) => q.packageId === pkg.id), addenda);
    return { pkg, chosen };
  });

  const cents = (amount: number) => Math.round(amount * 100);
  const quoteCents = rows.reduce((sum, row) => sum + cents(row.chosen?.price ?? 0), 0);
  const otherCents = bid.otherCosts.reduce((sum, cost) => sum + cents(cost.amount), 0);
  const costCents = quoteCents + otherCents;
  // No margin decided = no price, so an unfinished bid is never mistaken for a finished one.
  // (0% is a decision.)
  const marginCents =
    bid.marginPercent === undefined
      ? undefined
      : Math.round((costCents * Math.round(bid.marginPercent * 100)) / 10000);
  const priceCents = marginCents === undefined ? undefined : costCents + marginCents;
  const gstCents = priceCents === undefined ? undefined : Math.round(priceCents / 10);
  const dollars = (value?: number) => (value === undefined ? undefined : value / 100);

  return {
    rows,
    quotesTotal: quoteCents / 100,
    otherTotal: otherCents / 100,
    costTotal: costCents / 100,
    margin: dollars(marginCents),
    price: dollars(priceCents), // excluding GST
    gst: dollars(gstCents), // 10%
    priceWithGst: dollars(priceCents === undefined ? undefined : priceCents + gstCents!),
    uncovered: rows.filter((row) => row.chosen?.price === undefined).length,
    unconfirmed: rows.filter((row) => (row.chosen?.missedAddenda.length ?? 0) > 0).length,
  };
}

export type BidTotals = ReturnType<typeof calculateBid>;

// What a person should look at before relying on the price.
export function bidWarnings({ uncovered, unconfirmed }: BidTotals) {
  return [
    uncovered > 0 &&
      `${uncovered} ${uncovered === 1 ? "package has" : "packages have"} no quote chosen`,
    unconfirmed > 0 &&
      `${unconfirmed} ${unconfirmed === 1 ? "price is" : "prices are"} not confirmed`,
  ].filter((warning): warning is string => Boolean(warning));
}
