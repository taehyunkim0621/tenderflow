import { AttachmentList } from "@/components/quotes/AttachmentList";
import { formatCurrency, formatDate, formatDateTime } from "@/lib/format";
import { currentQuote } from "@/lib/quotes/current";
import type { ReceivedQuote } from "@/lib/quotes/received";

const price = (amount?: number) => (amount === undefined ? "No amount" : formatCurrency(amount));

// One package's quotes, one line per company, lowest current price first.
export function PackageQuotes({ quotes }: { quotes: ReceivedQuote[] }) {
  if (quotes.length === 0) return null;

  const companies = [...new Set(quotes.map((quote) => quote.organisationId))].map((id) => {
    const all = quotes.filter((quote) => quote.organisationId === id); // newest first
    const current = currentQuote(all);
    // Was something newer than the current quote taken back? Then say so.
    const laterWithdrawn =
      current &&
      all.find(
        (quote) =>
          quote.status === "WITHDRAWN" &&
          Date.parse(quote.submittedAt) > Date.parse(current.submittedAt),
      );
    return { id, name: all[0].companyName, all, current, laterWithdrawn };
  });

  // Priced quotes by price, then quotes with no amount, then companies with nothing current.
  const rank = (company: (typeof companies)[number]) =>
    company.current ? (company.current.amount ?? Number.MAX_SAFE_INTEGER) : Infinity;
  companies.sort((a, b) => (rank(a) === rank(b) ? a.name.localeCompare(b.name) : rank(a) - rank(b)));

  return (
    <div className="mt-3 rounded-md border border-border p-3 text-sm">
      <h4 className="font-semibold">Quotes received (excluding GST)</h4>
      <ul className="mt-1 divide-y divide-border">
        {companies.map(({ id, name, all, current, laterWithdrawn }) => {
          const others = all.filter((quote) => quote !== current);
          return (
            <li key={id} className="py-2">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="font-medium">{name}</span>
                <span className={current ? "font-semibold" : "text-muted"}>
                  {current ? price(current.amount) : "No current quote"}
                </span>
              </div>
              {current && <p className="text-muted">Submitted {formatDateTime(current.submittedAt)}</p>}
              {current && <AttachmentList attachments={current.attachments} />}
              {laterWithdrawn && (
                <p className="font-medium text-status-closing-fg">
                  A later quote was withdrawn
                  {laterWithdrawn.withdrawnAt && ` on ${formatDate(laterWithdrawn.withdrawnAt)}`}.
                  Check this price still stands.
                </p>
              )}
              {others.length > 0 && (
                <details>
                  <summary className="cursor-pointer text-muted hover:text-foreground">
                    History ({others.length})
                  </summary>
                  <ul className="mt-1 flex flex-col gap-1">
                    {others.map((quote) => (
                      <li key={quote.id} className="text-muted">
                        {price(quote.amount)} · submitted {formatDateTime(quote.submittedAt)} ·{" "}
                        {quote.status === "WITHDRAWN"
                          ? `Withdrawn${quote.withdrawnAt ? ` ${formatDate(quote.withdrawnAt)}` : ""}`
                          : "Replaced"}
                        <AttachmentList attachments={quote.attachments} />
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
