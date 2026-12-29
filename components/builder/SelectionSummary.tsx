import { addendaNames } from "@/lib/addenda-names";
import { formatCurrency } from "@/lib/format";
import type { ReceivedQuote } from "@/lib/quotes/received";
import { describeSelection, type QuoteSelection } from "@/lib/selections";
import type { Addendum } from "@/types/addendum";

// Every package, the quote chosen for it, the gaps and the total. Read-only: choosing is
// done in each package's quotes box.
export function SelectionSummary({ packages, quotes, selections, addenda }: {
  packages: { id: string; name: string }[];
  quotes: ReceivedQuote[];
  selections: QuoteSelection[];
  addenda: Addendum[];
}) {
  const rows = packages.map((pkg) => {
    const selection = selections.find((s) => s.packageId === pkg.id);
    const chosen =
      selection &&
      describeSelection(selection, quotes.filter((q) => q.packageId === pkg.id), addenda);
    return { pkg, chosen };
  });
  // Added up in whole cents, so decimals never drift.
  const total = rows.reduce((sum, row) => sum + Math.round((row.chosen?.price ?? 0) * 100), 0) / 100;
  const uncovered = rows.filter((row) => row.chosen?.price === undefined).length;
  const unconfirmed = rows.filter((row) => (row.chosen?.missedAddenda.length ?? 0) > 0).length;

  return (
    <section className="mt-6 rounded-card border border-border bg-surface p-6">
      <h2 className="text-lg font-semibold">Quotes in your bid</h2>
      <p className="mt-1 text-sm text-muted">
        Private to your company. Choosing a quote is not an award, and nobody is told.
      </p>
      <ul className="mt-3 divide-y divide-border text-sm">
        {rows.map(({ pkg, chosen }) => (
          <li key={pkg.id} className="flex items-start justify-between gap-4 py-2">
            <div>
              <p className="font-medium">{pkg.name}</p>
              <p className="text-muted">{chosen ? chosen.quote.companyName : "No quote chosen"}</p>
              {chosen?.withdrawn && <Warning>This quote was withdrawn. Choose another.</Warning>}
              {chosen?.replaced && <Warning>The company has sent a newer quote.</Warning>}
              {chosen && chosen.missedAddenda.length > 0 && (
                <Warning>
                  Not confirmed since {addendaNames(chosen.missedAddenda)}. May not include it.
                </Warning>
              )}
            </div>
            <span className={chosen?.price === undefined ? "text-muted" : "font-semibold"}>
              {chosen?.price === undefined ? "Not covered" : formatCurrency(chosen.price)}
            </span>
          </li>
        ))}
      </ul>
      <div className="mt-2 flex items-baseline justify-between gap-4 border-t border-border pt-3">
        <span className="font-semibold">Total (excluding GST)</span>
        <span className="text-lg font-bold">{formatCurrency(total)}</span>
      </div>
      {(uncovered > 0 || unconfirmed > 0) && (
        <p className="mt-1 text-right text-sm font-medium text-status-closing-fg">
          {[
            uncovered > 0 && `${uncovered} ${uncovered === 1 ? "package" : "packages"} not covered`,
            unconfirmed > 0 && `${unconfirmed} ${unconfirmed === 1 ? "price" : "prices"} not confirmed`,
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
      )}
    </section>
  );
}

function Warning({ children }: { children: React.ReactNode }) {
  return <p className="text-xs font-medium text-status-closing-fg">⚠ {children}</p>;
}
