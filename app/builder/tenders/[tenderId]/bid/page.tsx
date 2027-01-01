import { Suspense } from "react";
import Link from "next/link";
import { formatCurrency } from "@/lib/format";
import { notFound } from "next/navigation";
import { BidSections } from "@/components/builder/BidSections";
import { SelectionSummary } from "@/components/builder/SelectionSummary";
import { SiteHeader } from "@/components/SiteHeader";
import { getAddenda } from "@/lib/addenda";
import { calculateBid } from "@/lib/bid-totals";
import { getBid } from "@/lib/bids";
import { getOwnTender } from "@/lib/builder/queries";
import { getCurrentHeadContractor } from "@/lib/current-organisation";
import { getReceivedQuotes } from "@/lib/quotes/received";
import { getSelections } from "@/lib/selections";

export const metadata = {
  title: "Your bid | TenderFlow",
};

// Pricing the bid, kept apart from running the tender.
export default function BidPage({ params }: PageProps<"/builder/tenders/[tenderId]/bid">) {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-4xl flex-1 px-6 py-10">
        <Suspense fallback={<p className="mt-8 text-muted">Loading your bid…</p>}>
          <BidContent params={params} />
        </Suspense>
      </main>
    </>
  );
}

async function BidContent({ params }: { params: PageProps<"/builder/tenders/[tenderId]/bid">["params"] }) {
  const { tenderId } = await params;
  const company = await getCurrentHeadContractor();
  const own = await getOwnTender(company.id, tenderId);
  if (!own || own.tender.status === "DRAFT" || own.tender.status === "CANCELLED") notFound();

  const [quotes, selections, addenda, bid] = await Promise.all([
    getReceivedQuotes(tenderId),
    getSelections(tenderId),
    getAddenda(tenderId),
    getBid(tenderId),
  ]);
  const totals = calculateBid({
    packages: own.tender.tradePackages, quotes, selections, addenda: addenda.issued, bid,
  });

  return (
    <>
      <Link href={`/builder/tenders/${tenderId}?tab=bid`} className="text-sm text-muted hover:text-foreground">
        ← Back to tender
      </Link>
      <h1 className="mt-4 text-3xl font-bold">Your bid</h1>
      <p className="mt-1 text-muted">{own.tender.project.name}. Private to your company.</p>
      {/* Stays at the top while you work down the page, so you see each change to the price. */}
      <dl className="sticky top-0 z-10 mt-4 flex flex-wrap items-baseline justify-between gap-x-6 border-b border-border bg-background py-3 text-sm">
        <div className="flex items-baseline gap-2">
          <dt className="text-muted">Bid price (excl. GST)</dt>
          <dd className="text-2xl font-bold">{totals.price === undefined ? "Set a margin" : formatCurrency(totals.price)}</dd>
        </div>
        <div className="flex gap-2 text-muted">
          <dt>Total cost</dt>
          <dd className="font-medium text-foreground">{formatCurrency(totals.costTotal)}</dd>
        </div>
      </dl>
      <SelectionSummary totals={totals} />
      <BidSections tenderId={tenderId} bid={bid} totals={totals} />
    </>
  );
}
