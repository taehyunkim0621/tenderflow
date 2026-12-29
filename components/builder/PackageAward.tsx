import { ActionForm } from "@/components/ActionForm";
import { buttonClass, fieldClass, primaryClass } from "@/components/builder/fields";
import { addendaAfterQuote } from "@/lib/addenda";
import { addendaNames } from "@/lib/addenda-names";
import { isLiveAward, type Award, type AwardStatus } from "@/lib/awards";
import { awardPackage, withdrawAward } from "@/lib/builder/actions";
import { formatCurrency, formatDateTime } from "@/lib/format";
import { currentQuote } from "@/lib/quotes/current";
import type { ReceivedQuote } from "@/lib/quotes/received";
import type { QuoteSelection } from "@/lib/selections";
import type { Addendum } from "@/types/addendum";

const statusLabels: Record<AwardStatus, string> = {
  AWAITING_ACCEPTANCE: "Waiting for them to accept",
  AWARDED: "Awarded",
  DECLINED: "Declined",
  WITHDRAWN: "Withdrawn",
};

// One package on the result page: who has it, or who could be given it.
export function PackageAward({ name, quotes, addenda, selection, awards, isAdmin }: {
  name: string;
  quotes: ReceivedQuote[]; // this package's
  addenda: Addendum[]; // the tender's issued ones
  selection?: QuoteSelection; // the quote priced in the bid
  awards: Award[]; // this package's, newest first
  isAdmin: boolean;
}) {
  const companyOf = (quoteId: string) =>
    quotes.find((q) => q.id === quoteId)?.companyName ?? "Unknown company";
  const live = awards.find(isLiveAward);
  const past = awards.filter((award) => award !== live);

  // Each company's current quote. The one priced in the bid goes first.
  const current = [...new Set(quotes.map((q) => q.organisationId))]
    .map((id) => currentQuote(quotes.filter((q) => q.organisationId === id)))
    .filter((q) => q !== undefined)
    .sort((a, b) => Number(b.id === selection?.quoteId) - Number(a.id === selection?.quoteId));
  const inBid = current.find((q) => q.id === selection?.quoteId);

  // Who would see "Not selected". A company that declined, or had an award withdrawn, keeps
  // seeing that instead.
  const hadAward = new Set(
    awards.map((a) => quotes.find((q) => q.id === a.quoteId)?.organisationId),
  );
  const notSelected = (chosen: ReceivedQuote) =>
    current
      .filter((q) => q.organisationId !== chosen.organisationId && !hadAward.has(q.organisationId))
      .map((q) => q.companyName);

  const awardForm = (quote: ReceivedQuote) => {
    const typed = quote.id === selection?.quoteId ? selection.amount : undefined;
    const missed = addendaAfterQuote(addenda, quote.packageId, quote);
    const others = notSelected(quote);
    return (
      <details key={quote.id} className="mt-2">
        <summary className={`inline-block cursor-pointer ${quote === inBid ? primaryClass : buttonClass}`}>
          Award to {quote.companyName}
          {quote.amount !== undefined && ` · ${formatCurrency(quote.amount)}`}
        </summary>
        <ActionForm action={awardPackage} className="mt-2 flex max-w-md flex-col gap-2">
          <input type="hidden" name="packageId" value={quote.packageId} />
          <input type="hidden" name="quoteId" value={quote.id} />
          <p className="text-muted">
            {missed.length > 0
              ? `${quote.companyName} will be asked to accept or decline, because their price is from before ${addendaNames(missed)}.`
              : `${quote.companyName} will see that the package is theirs.`}
            {others.length > 0 &&
              ` ${others.join(", ")} will see "Not selected"${missed.length > 0 ? " once it is accepted" : ""}.`}
          </p>
          {quote.amount === undefined && (
            <label className="block">
              <span className="mb-1 block text-muted">Price from the files, excluding GST</span>
              <input name="amount" required inputMode="decimal" defaultValue={typed} className={fieldClass} />
            </label>
          )}
          {inBid && quote !== inBid && (
            <label className="block">
              <span className="mb-1 block text-muted">Why not the company in your bid? (private, optional)</span>
              <input name="reason" maxLength={500} className={fieldClass} />
            </label>
          )}
          <div>
            <button type="submit" className={buttonClass}>Confirm award</button>
          </div>
        </ActionForm>
      </details>
    );
  };

  return (
    <li className="rounded-card border border-border bg-surface p-5 text-sm">
      <h3 className="text-base font-semibold">{name}</h3>

      {live ? (
        <div className="mt-2">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <span className="font-medium">{companyOf(live.quoteId)}</span>
            <span className="font-semibold">{formatCurrency(live.amount)}</span>
          </div>
          <p className="font-medium text-status-quoted-fg">
            {statusLabels[live.status]}
            <span className="font-normal text-muted"> · offered {formatDateTime(live.awardedAt)}</span>
          </p>
          {live.privateReason && <p className="text-muted">{live.privateReason}</p>}
          {isAdmin && (
            <details className="mt-2">
              <summary className="cursor-pointer text-muted hover:text-foreground">Withdraw award</summary>
              <p className="mt-1 text-muted">
                {companyOf(live.quoteId)} will see that it was withdrawn. You can award the package again.
              </p>
              <ActionForm action={withdrawAward} className="mt-2">
                <input type="hidden" name="awardId" value={live.id} />
                <button type="submit" className={buttonClass}>Confirm withdraw</button>
              </ActionForm>
            </details>
          )}
        </div>
      ) : current.length === 0 ? (
        <p className="mt-2 text-muted">No quotes to award.</p>
      ) : (
        <div className="mt-2">
          <p className="text-muted">
            Not awarded.{" "}
            {inBid ? `Your bid priced ${inBid.companyName}.` : "Your bid has no current quote for this package."}
          </p>
          {isAdmin &&
            (inBid ? (
              <>
                {awardForm(inBid)}
                {current.length > 1 && (
                  <details className="mt-2">
                    <summary className="cursor-pointer text-muted hover:text-foreground">Award someone else</summary>
                    {current.filter((q) => q !== inBid).map(awardForm)}
                  </details>
                )}
              </>
            ) : (
              current.map(awardForm)
            ))}
        </div>
      )}

      {past.length > 0 && (
        <ul className="mt-3 border-t border-border pt-2 text-muted">
          {past.map((award) => (
            <li key={award.id}>
              {companyOf(award.quoteId)} · {formatCurrency(award.amount)} · {statusLabels[award.status]}{" "}
              {formatDateTime(award.withdrawnAt ?? award.respondedAt ?? award.awardedAt)}
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}
