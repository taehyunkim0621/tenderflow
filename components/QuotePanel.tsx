import { ActionForm } from "@/components/ActionForm";
import { AttachmentList } from "@/components/quotes/AttachmentList";
import { AttachmentUpload } from "@/components/quotes/AttachmentUpload";
import { addendaNames } from "@/lib/addenda-names";
import { formatCurrency, formatDateTime } from "@/lib/format";
import { confirmQuote, discardDraft, saveQuote, withdrawQuote } from "@/lib/quotes/actions";
import { currentQuote } from "@/lib/quotes/current";
import type { Addendum } from "@/types/addendum";
import type { PackageTrackingStatus } from "@/types/package-tracking";
import type { Quote } from "@/types/quote";
import { buttonClass, fieldClass, summaryClass } from "@/components/styles";

type QuotePanelProps = {
  tradePackageId: string;
  trackingStatus?: PackageTrackingStatus;
  quotes: Quote[]; // this package's quotes, newest first
  canRespond: boolean; // tender open AND package not past its quote due time
  sinceQuote: Addendum[]; // addenda issued after the current quote was submitted
};

// "Current" and "Replaced" are both SUBMITTED in the database; see lib/quotes/current.ts.
const quoteBadges = {
  CURRENT: { label: "Current", className: "bg-status-quoted-bg text-status-quoted-fg" },
  REPLACED: { label: "Replaced", className: "bg-surface-muted text-muted" },
  WITHDRAWN: { label: "Withdrawn", className: "bg-surface-muted text-muted" },
};

const amountText = (quote: Quote) =>
  quote.amount !== undefined ? formatCurrency(quote.amount) : "No amount recorded";

// Everything about quotes for ONE package: the draft form, and the history of
// submitted / withdrawn quotes. A server component: it only shows data and hands
// the forms to the Server Actions.
export function QuotePanel({
  tradePackageId,
  trackingStatus,
  quotes,
  canRespond,
  sinceQuote,
}: QuotePanelProps) {
  const draft = quotes.find((quote) => quote.status === "DRAFT");
  const history = quotes.filter((quote) => quote.status !== "DRAFT");
  const current = currentQuote(history);
  const hasSubmitted = current !== undefined;
  // What would take over if the current quote were withdrawn.
  const previous = currentQuote(history.filter((quote) => quote !== current));

  // You can prepare quotes once you are Quoting (or Quoted, to send a revision).
  const canPrepare = canRespond && (trackingStatus === "QUOTING" || trackingStatus === "QUOTED");

  if (!canPrepare && history.length === 0) return null;

  return (
    <div className="mt-4 border-t border-border pt-4">
      {current && sinceQuote.length > 0 && (
        <div className="mb-4 rounded-md border border-status-closing-fg/40 bg-status-closing-bg p-3 text-sm">
          <p className="font-semibold text-status-closing-fg">
            {canRespond ? "Check your quote" : "Your quote does not include a later addendum"}
          </p>
          <p className="mt-1">
            {addendaNames(sinceQuote)} {sinceQuote.length === 1 ? "was" : "were"} issued after you
            {current.confirmedAt ? " confirmed " : " submitted "}
            {current.amount !== undefined ? formatCurrency(current.amount) : "your quote"}.
          </p>
          <p className="mt-1 text-muted">
            {!canRespond
              ? "Quotes for this package have closed, so it can no longer be changed."
              : canPrepare
                ? "Read the addenda above, then choose one:"
                : "Read the addenda above. To revise or confirm your price, set this package back to Quoting."}
          </p>
          {canPrepare && (
            <div className="mt-2 flex flex-wrap items-start gap-2">
              {/* Two steps, so nobody confirms a price by a stray click. */}
              <details>
                <summary className={`cursor-pointer list-none ${buttonClass}`}>
                  My price still stands
                </summary>
                <p className="mt-2 max-w-md">
                  Your amount and files stay as they are. The head contractor will see that you
                  confirmed them after {addendaNames(sinceQuote)}.
                </p>
                <ActionForm action={confirmQuote} className="mt-2">
                  <input type="hidden" name="quoteId" value={current.id} />
                  {sinceQuote.map((a) => (
                    <input key={a.id} type="hidden" name="addendumId" value={a.id} />
                  ))}
                  <button type="submit" className={buttonClass}>Confirm my price</button>
                </ActionForm>
              </details>
              {/* A plain link that jumps to the amount box of the form below. */}
              <a href={`#amount-${tradePackageId}`} className={buttonClass}>
                Revise quote
              </a>
            </div>
          )}
        </div>
      )}
      {canPrepare && (
        // Once you have submitted, the form folds behind a "Revise quote" button. It stays
        // open while there is something to finish: a draft, or an addendum to answer.
        // The key: a newly submitted quote gives a new id, so React starts the fold
        // again from closed, even if you had opened it by hand.
        <details key={current?.id ?? "first"} open={!hasSubmitted || Boolean(draft) || sinceQuote.length > 0}>
          {/* Before the first quote there is nothing to fold, so no button. */}
          <summary className={hasSubmitted ? `w-fit cursor-pointer list-none ${buttonClass}` : "hidden"}>
            Revise quote
          </summary>
          {!hasSubmitted && <h4 className="text-sm font-semibold">Your quote</h4>}

          {draft && (
            <p className="mt-1 text-sm font-medium text-status-closing-fg">
              Draft only: the head contractor cannot see it until you submit.
            </p>
          )}

          {/* resetKey: fresh fields when the saved amount or notes change, or a quote is
              submitted. Not for an attached file, so typing is not lost then. */}
          <ActionForm resetKey={`${draft?.amount}|${draft?.notes}|${history.length}`} success="Quote saved." action={saveQuote} className="mt-2 flex flex-col gap-3">
            <input type="hidden" name="tradePackageId" value={tradePackageId} />
            <input type="hidden" name="draftUpdatedAt" value={draft?.updatedAt ?? ""} />
            <div>
              <label htmlFor={`amount-${tradePackageId}`} className="mb-1 block text-xs text-muted">
                Amount, AUD excluding GST (or attach your quote below)
              </label>
              <input
                id={`amount-${tradePackageId}`}
                name="amount"
                type="text"
                inputMode="decimal"
                placeholder="e.g. 485000"
                defaultValue={draft?.amount ?? ""}
                className={fieldClass}
              />
            </div>
            <div>
              <label htmlFor={`notes-${tradePackageId}`} className="mb-1 block text-xs text-muted">
                Internal notes (optional, not sent to the head contractor)
              </label>
              <textarea
                id={`notes-${tradePackageId}`}
                name="notes"
                rows={3}
                maxLength={2000}
                defaultValue={draft?.notes ?? ""}
                className={fieldClass}
              />
            </div>
            <p className="text-xs text-muted">
              Submitting sends the amount and attached files to the head contractor. Notes are
              never sent.
            </p>
            <div className="flex flex-wrap gap-2">
              {/* Two buttons, one form: the clicked button's name/value arrives as "intent". */}
              <button type="submit" name="intent" value="save" className={buttonClass}>
                Save draft
              </button>
              <button type="submit" name="intent" value="submit" className={buttonClass}>
                {hasSubmitted ? "Submit revised quote" : "Submit quote"}
              </button>
            </div>
          </ActionForm>

          <div className="mt-4">
            <h5 className="text-sm font-semibold">Attached files</h5>
            {draft && <AttachmentList attachments={draft.attachments} removable />}
            {(draft?.attachments.length ?? 0) < 5 ? (
              // No "key": the upload creates the draft part-way through, and must not restart.
              <AttachmentUpload tradePackageId={tradePackageId} quoteId={draft?.id} />
            ) : (
              <p className="mt-1 text-xs text-muted">Five files is the most a quote can have.</p>
            )}
            {hasSubmitted && (
              <p className="mt-1 text-xs text-muted">
                A revised quote does not copy earlier files. Attach everything it needs.
              </p>
            )}
          </div>

          {draft && (
            <ActionForm action={discardDraft}>
              <input type="hidden" name="tradePackageId" value={tradePackageId} />
              <button type="submit" className="mt-2 text-xs text-muted hover:text-foreground">
                Discard draft
              </button>
            </ActionForm>
          )}
        </details>
      )}

      {/* Also the confirmation you see after submitting, once the form has folded away. */}
      {current && sinceQuote.length === 0 && (
        <p className="mt-2 text-sm font-medium text-status-quoted-fg">
          ✓ You {current.confirmedAt ? "confirmed this price" : "submitted this quote"} on{" "}
          {formatDateTime((current.confirmedAt ?? current.submittedAt)!)}
        </p>
      )}

      {history.length > 0 && (
        <details className="mt-3">
          <summary className={summaryClass}>Quote history ({history.length})</summary>
          <ul className="mt-2 flex flex-col gap-2">
            {history.map((quote) => {
              const badge =
                quoteBadges[
                  quote.status === "WITHDRAWN" ? "WITHDRAWN" : quote === current ? "CURRENT" : "REPLACED"
                ];
              return (
                <li key={quote.id} className="rounded-md bg-surface-muted p-3 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${badge.className}`}
                      >
                        {badge.label}
                      </span>
                      <span className="font-medium">
                        {amountText(quote)}
                      </span>
                      {quote === current && sinceQuote.length > 0 && (
                        <span className="text-xs font-medium text-status-closing-fg">
                          Before {addendaNames(sinceQuote)}
                        </span>
                      )}
                    </div>
                    {/* A withdrawn quote keeps the time it was originally submitted. */}
                    {quote.submittedAt && (
                      <span className="text-xs text-muted">
                        Submitted {formatDateTime(quote.submittedAt)}
                      </span>
                    )}
                  </div>
                  {quote.notes && <p className="mt-2 text-muted">{quote.notes}</p>}
                  <AttachmentList attachments={quote.attachments} />
                  {quote.status === "SUBMITTED" && canRespond && (
                    // Two steps, so the effect can be explained before it happens.
                    <details className="mt-2">
                      <summary className="cursor-pointer text-xs text-muted hover:text-foreground">
                        Withdraw this quote
                      </summary>
                      <p className="mt-1 text-xs">
                        {quote !== current
                          ? "Your current quote is not affected."
                          : previous
                            ? `Your earlier quote (${amountText(previous)}) will become current again, and the head contractor will be able to see that a later one was withdrawn.`
                            : "You will have no submitted quote for this package."}
                      </p>
                      <ActionForm action={withdrawQuote}>
                        <input type="hidden" name="quoteId" value={quote.id} />
                        <button type="submit" className={`mt-2 ${buttonClass}`}>
                          Confirm withdraw
                        </button>
                      </ActionForm>
                    </details>
                  )}
                </li>
              );
            })}
          </ul>
        </details>
      )}
    </div>
  );
}
