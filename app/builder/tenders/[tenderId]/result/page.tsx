import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PackageAward } from "@/components/builder/PackageAward";
import { ResultForms } from "@/components/builder/ResultForms";
import { SiteHeader } from "@/components/SiteHeader";
import { getAddenda } from "@/lib/addenda";
import { getAwards, getTenderResult, isLiveAward } from "@/lib/awards";
import { getOwnTender } from "@/lib/builder/queries";
import { getCurrentHeadContractor } from "@/lib/current-organisation";
import { formatCurrency } from "@/lib/format";
import { getReceivedQuotes } from "@/lib/quotes/received";
import { describeSelection, getSelections } from "@/lib/selections";

export const metadata = {
  title: "Outcome and awards | TenderFlow",
};

export default function ResultPage({ params }: PageProps<"/builder/tenders/[tenderId]/result">) {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-4xl flex-1 px-6 py-10">
        <Suspense fallback={<p className="mt-8 text-muted">Loading the outcome…</p>}>
          <ResultContent params={params} />
        </Suspense>
      </main>
    </>
  );
}

async function ResultContent({ params }: { params: PageProps<"/builder/tenders/[tenderId]/result">["params"] }) {
  const { tenderId } = await params;
  const company = await getCurrentHeadContractor();
  const own = await getOwnTender(company.id, tenderId);
  if (!own) notFound();
  const { tender } = own;
  // Only a closed tender has a result. The database applies the same rule.
  // Reading the clock is fine here: this renders per request.
  // eslint-disable-next-line react-hooks/purity
  const closed = tender.status === "CLOSED" || (tender.status === "OPEN" && Date.parse(tender.closesAt) <= Date.now());
  if (!closed) notFound();

  const [result, awards, quotes, selections, addenda] = await Promise.all([
    getTenderResult(tenderId),
    getAwards(tenderId),
    getReceivedQuotes(tenderId),
    getSelections(tenderId),
    getAddenda(tenderId),
  ]);
  const isAdmin = company.role === "ADMIN";

  const rows = tender.tradePackages.map((pkg) => {
    const packageQuotes = quotes.filter((q) => q.packageId === pkg.id);
    const selection = selections.find((s) => s.packageId === pkg.id);
    const packageAwards = awards.filter((a) => a.packageId === pkg.id);
    return {
      pkg,
      quotes: packageQuotes,
      selection,
      awards: packageAwards,
      live: packageAwards.find(isLiveAward),
      bidPrice: selection && describeSelection(selection, packageQuotes, addenda.issued)?.price,
    };
  });

  // Awarded against what the bid priced, over the awarded packages only. In whole cents.
  const awarded = rows.filter((row) => row.live);
  const cents = (amount: number) => Math.round(amount * 100);
  const awardedCents = awarded.reduce((sum, row) => sum + cents(row.live!.amount), 0);
  const pricedCents = awarded.reduce((sum, row) => sum + cents(row.bidPrice ?? 0), 0);
  const difference = (awardedCents - pricedCents) / 100;
  const unpriced = awarded.filter((row) => row.bidPrice === undefined).length;

  return (
    <>
      <Link href={`/builder/tenders/${tenderId}?tab=bid`} className="text-sm text-muted hover:text-foreground">
        ← Back to tender
      </Link>
      <h1 className="mt-4 text-3xl font-bold">Outcome and awards</h1>
      <p className="mt-1 text-muted">{tender.project.name}</p>

      <ResultForms
        tenderId={tenderId}
        result={result}
        told={awards.length > 0 || !!result?.notifiedAt}
        isAdmin={isAdmin}
        // A Set keeps each company once, however many packages it quoted.
        quoters={new Set(quotes.filter((q) => q.status === "SUBMITTED").map((q) => q.organisationId)).size}
      />

      {result?.result === "WON" && (
        <section className="mt-6">
          <h2 className="text-lg font-semibold">
            Packages ({awarded.length} of {rows.length} awarded)
          </h2>
          <p className="mt-1 text-sm text-muted">
            You do not have to award every package. Prices exclude GST.
          </p>
          <ul className="mt-3 flex flex-col gap-3">
            {rows.map((row) => (
              <PackageAward
                key={row.pkg.id}
                name={row.pkg.name}
                quotes={row.quotes}
                addenda={addenda.issued}
                selection={row.selection}
                awards={row.awards}
                isAdmin={isAdmin}
              />
            ))}
          </ul>

          {awarded.length > 0 && (
            <div className="mt-3 rounded-card border border-border bg-surface p-5 text-sm">
              <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1">
                <dt>Awarded, including any waiting to be accepted</dt>
                <dd className="text-right font-semibold">{formatCurrency(awardedCents / 100)}</dd>
                <dt>What your bid priced for those packages</dt>
                <dd className="text-right">{formatCurrency(pricedCents / 100)}</dd>
                <dt>Difference</dt>
                <dd className="text-right font-semibold">
                  {difference === 0
                    ? "None"
                    : `${formatCurrency(Math.abs(difference))} ${difference > 0 ? "more" : "less"}`}
                </dd>
              </dl>
              <p className="mt-2 text-muted">
                {unpriced > 0 &&
                  `${unpriced} awarded ${unpriced === 1 ? "package was" : "packages were"} not priced from a quote in your bid. `}
                Your price to the client does not change.
              </p>
            </div>
          )}
        </section>
      )}
    </>
  );
}
