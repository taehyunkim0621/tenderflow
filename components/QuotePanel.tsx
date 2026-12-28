import { ActionForm } from "@/components/ActionForm";
import { formatCurrency, formatDateTime } from "@/lib/format";
import { discardDraft, saveQuote, withdrawQuote } from "@/lib/quotes/actions";
import type { PackageTrackingStatus } from "@/types/package-tracking";
import type { Quote, QuoteStatus } from "@/types/quote";

type QuotePanelProps = {
  tradePackageId: string;
  trackingStatus?: PackageTrackingStatus;
  quotes: Quote[]; // this package's quotes, newest first
  canRespond: boolean; // tender open AND package not past its quote due time
};

const quoteBadges: Record<QuoteStatus, { label: string; className: string }> = {
  DRAFT: { label: "Draft", className: "bg-surface-muted text-muted" },
  SUBMITTED: {
    label: "Submitted",
    className: "bg-status-quoted-bg text-status-quoted-fg",
  },
  WITHDRAWN: { label: "Withdrawn", className: "bg-surface-muted text-muted" },
};

const buttonClass =
  "rounded-md border border-border bg-surface px-3 py-1.5 text-sm font-medium hover:bg-surface-muted";
const fieldClass = "w-full rounded-md border border-border bg-surface px-3 py-2 text-sm";

// Everything about quotes for ONE package: the draft form, and the history of
// submitted / withdrawn quotes. A server component: it only shows data and hands
// the forms to the Server Actions.
export function QuotePanel({
  tradePackageId,
  trackingStatus,
  quotes,
  canRespond,
}: QuotePanelProps) {
  const draft = quotes.find((quote) => quote.status === "DRAFT");
  const history = quotes.filter((quote) => quote.status !== "DRAFT");
  const hasSubmitted = history.some((quote) => quote.status === "SUBMITTED");

  // You can prepare quotes once you are Quoting (or Quoted, to send a revision).
  const canPrepare = canRespond && (trackingStatus === "QUOTING" || trackingStatus === "QUOTED");

  if (!canPrepare && history.length === 0) return null;

  return (
    <div className="mt-4 border-t border-border pt-4">
      {canPrepare && (
        <div>
          <h4 className="text-sm font-semibold">
            {hasSubmitted ? "Revised quote" : "Your quote"}
          </h4>

          {/* key: a new form (with fresh fields) when the draft changes, appears or goes away,
              or a quote is submitted. So the fields always match "draftUpdatedAt" below. */}
          <ActionForm resetKey={draft?.updatedAt ?? `new-${history.length}`} success="Quote saved." action={saveQuote} className="mt-2 flex flex-col gap-3">
            <input type="hidden" name="tradePackageId" value={tradePackageId} />
            <input type="hidden" name="draftUpdatedAt" value={draft?.updatedAt ?? ""} />
            <div>
              <label htmlFor={`amount-${tradePackageId}`} className="mb-1 block text-xs text-muted">
                Amount, AUD (optional)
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

          {draft && (
            <ActionForm action={discardDraft}>
              <input type="hidden" name="tradePackageId" value={tradePackageId} />
              <button type="submit" className="mt-2 text-xs text-muted hover:text-foreground">
                Discard draft
              </button>
            </ActionForm>
          )}
        </div>
      )}

      {history.length > 0 && (
        <div className={canPrepare ? "mt-5" : ""}>
          <h4 className="text-sm font-semibold">Previous quotes</h4>
          <ul className="mt-2 flex flex-col gap-2">
            {history.map((quote) => {
              const badge = quoteBadges[quote.status];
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
                        {quote.amount !== undefined ? formatCurrency(quote.amount) : "No amount recorded"}
                      </span>
                    </div>
                    {/* A withdrawn quote keeps the time it was originally submitted. */}
                    {quote.submittedAt && (
                      <span className="text-xs text-muted">
                        Submitted {formatDateTime(quote.submittedAt)}
                      </span>
                    )}
                  </div>
                  {quote.notes && <p className="mt-2 text-muted">{quote.notes}</p>}
                  {quote.status === "SUBMITTED" && canRespond && (
                    <ActionForm action={withdrawQuote}>
                      <input type="hidden" name="quoteId" value={quote.id} />
                      <button type="submit" className="mt-2 text-xs text-muted hover:text-foreground">
                        Withdraw this quote
                      </button>
                    </ActionForm>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
