import { addendaNames } from "@/lib/addenda-names";
import type { BidTotals } from "@/lib/bid-totals";
import { formatCurrency } from "@/lib/format";

// Every package, the quote chosen for it and the gaps. Read-only: choosing is done in each
// package's quotes box.
export function SelectionSummary({ totals }: { totals: BidTotals }) {
  return (
    <section className="mt-6 rounded-card border border-border bg-surface p-6">
      <h2 className="text-lg font-semibold">Quotes in your bid</h2>
      <p className="mt-1 text-sm text-muted">
        Private to your company. Choosing a quote is not an award, and nobody is told.
      </p>
      <ul className="mt-3 divide-y divide-border text-sm">
        {totals.rows.map(({ pkg, chosen }) => (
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
        <span className="font-semibold">Selected quotes (excluding GST)</span>
        <span className="text-lg font-bold">{formatCurrency(totals.quotesTotal)}</span>
      </div>
    </section>
  );
}

function Warning({ children }: { children: React.ReactNode }) {
  return <p className="text-xs font-medium text-status-closing-fg">⚠ {children}</p>;
}
