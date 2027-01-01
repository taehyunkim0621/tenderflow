import { ActionForm } from "@/components/ActionForm";
import { AttachmentList } from "@/components/quotes/AttachmentList";
import { addendaAfterQuote } from "@/lib/addenda";
import { addendaNames } from "@/lib/addenda-names";
import { clearSelection, selectQuote } from "@/lib/builder/actions";
import { formatCurrency, formatDate, formatDateTime } from "@/lib/format";
import { currentQuote } from "@/lib/quotes/current";
import type { ReceivedQuote } from "@/lib/quotes/received";
import type { QuoteSelection } from "@/lib/selections";
import type { Addendum } from "@/types/addendum";
import { buttonClass, fieldClass } from "@/components/styles";

const price = (amount?: number) => (amount === undefined ? "No amount" : formatCurrency(amount));

// The same column widths for the headings and every row.
const columns = "sm:grid-cols-[minmax(0,1fr)_7rem_12rem_8rem] sm:gap-4 sm:[display:grid]";

// One package's quotes, one line per company, lowest current price first.
export function PackageQuotes({ quotes, addenda, selection, canSelect }: {
  quotes: ReceivedQuote[];
  addenda: Addendum[]; // the tender's issued ones
  selection?: QuoteSelection; // this package's
  canSelect: boolean; // published and not cancelled
}) {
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
    const missed = current ? addendaAfterQuote(addenda, current.packageId, current) : [];
    // Issued after it was submitted, but covered by a later "my price still stands".
    const confirmed = current?.confirmedAt
      ? addendaAfterQuote(addenda, current.packageId, { submittedAt: current.submittedAt }).filter(
          (a) => !missed.includes(a),
        )
      : [];
    return { id, name: all[0].companyName, all, current, laterWithdrawn, missed, confirmed };
  });

  // Priced quotes by price, then quotes with no amount, then companies with nothing current.
  const rank = (company: (typeof companies)[number]) =>
    company.current ? (company.current.amount ?? Number.MAX_SAFE_INTEGER) : Infinity;
  companies.sort((a, b) => (rank(a) === rank(b) ? a.name.localeCompare(b.name) : rank(a) - rank(b)));

  return (
    <div className="mt-3 rounded-md border border-border p-3 text-sm">
      <h4 className="font-semibold">Quotes received (excluding GST)</h4>
      {companies.some((company) => company.missed.length > 0) && (
        <p className="mt-1 text-muted">
          A price marked &quot;Submitted before&quot; an addendum may not allow for it, so compare
          with care.
        </p>
      )}
      {/* The chosen quote is no longer anyone's current one: say so, and let it be cleared. */}
      {selection && !companies.some((company) => company.current?.id === selection.quoteId) && (
        <div className="mt-1 rounded-md bg-status-closing-bg p-2 text-status-closing-fg">
          <p className="font-medium">
            The quote in your bid was replaced or withdrawn. Choose again below.
          </p>
          {canSelect && <ClearForm selection={selection} />}
        </div>
      )}
      {/* Column headings, on screens wide enough for columns. */}
      <div className={`mt-2 hidden border-b border-border pb-1 text-xs text-muted ${columns}`}>
        <span>Company</span>
        <span>Quote</span>
        <span>Submitted</span>
        <span>Your bid</span>
      </div>
      <ul className="divide-y divide-border">
        {companies.map(({ id, name, all, current, laterWithdrawn, missed, confirmed }) => {
          const others = all.filter((quote) => quote !== current);
          return (
            // A grid: four columns on wide screens, one under the other on a phone.
            <li key={id} className={`grid gap-1 py-2 ${columns}`}>
              <div>
                <p className="font-medium">{name}</p>
              {current && confirmed.length > 0 && (
                <p className="text-xs font-medium text-status-quoted-fg">
                  ✓ Price confirmed after {addendaNames(confirmed)}, {formatDateTime(current.confirmedAt!)}
                </p>
              )}
              {missed.length > 0 && (
                <p className="mt-1 inline-block rounded bg-status-closing-bg px-2 py-0.5 text-xs font-medium text-status-closing-fg">
                  Submitted before {addendaNames(missed)}
                </p>
              )}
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
              </div>
              <div className={current ? "font-semibold" : "text-muted"}>
                {current ? price(current.amount) : "No current quote"}
              </div>
              <div className="text-muted">
                {current && (
                  <>
                    <span className="sm:hidden">Submitted </span>
                    {formatDateTime(current.submittedAt)}
                  </>
                )}
              </div>
              <div>
                {current && selection?.quoteId === current.id && (
                  <>
                    <p className="font-medium text-status-quoted-fg">
                      ✓ In your bid
                      {current.amount === undefined && ` at ${price(selection.amount)}`}
                    </p>
                    {selection.reason && <p className="text-muted">{selection.reason}</p>}
                    {canSelect && <ClearForm selection={selection} />}
                  </>
                )}
              </div>
              {current && selection?.quoteId !== current.id && canSelect && (
                // A row of its own, so the form has room.
                <div className="sm:col-span-4">
                  <details className="mt-1">
                    <summary className={`inline-block cursor-pointer ${buttonClass}`}>
                      Use in bid
                    </summary>
                    <ActionForm action={selectQuote} className="mt-2 flex max-w-md flex-col gap-2">
                      <input type="hidden" name="packageId" value={current.packageId} />
                      <input type="hidden" name="quoteId" value={current.id} />
                      <input type="hidden" name="seenQuoteId" value={selection?.quoteId ?? ""} />
                      {current.amount === undefined && (
                        <label className="block">
                          <span className="mb-1 block text-muted">
                            Price from the files, excluding GST
                          </span>
                          <input name="amount" required inputMode="decimal" className={fieldClass} />
                        </label>
                      )}
                      <label className="block">
                        <span className="mb-1 block text-muted">Why this one? (private, optional)</span>
                        <input name="reason" maxLength={500} className={fieldClass} />
                      </label>
                      <div>
                        <button type="submit" className={buttonClass}>Confirm choice</button>
                      </div>
                    </ActionForm>
                  </details>
                                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function ClearForm({ selection }: { selection: QuoteSelection }) {
  return (
    <ActionForm action={clearSelection}>
      <input type="hidden" name="packageId" value={selection.packageId} />
      <input type="hidden" name="seenQuoteId" value={selection.quoteId} />
      <button type="submit" className="mt-1 text-xs underline">Remove from bid</button>
    </ActionForm>
  );
}
