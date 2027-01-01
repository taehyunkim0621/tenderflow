import { ActionForm } from "@/components/ActionForm";
import { ContactDetails } from "@/components/ContactDetails";
import { addendaNames } from "@/lib/addenda-names";
import { formatCurrency } from "@/lib/format";
import { respondToAward } from "@/lib/quotes/actions";
import { outcomeLabels, type PackageResultInfo } from "@/lib/results";
import type { Addendum } from "@/types/addendum";
import type { Contact } from "@/types/contact";

// What became of the company's quote for one package.
export function PackageResult({ packageId, result, builder, contact, sinceQuote }: {
  packageId: string;
  result: PackageResultInfo;
  builder: string; // the head contractor's name
  contact?: Contact;
  sinceQuote: Addendum[]; // issued after the quote being awarded
}) {
  const { outcome, amount, awardId } = result;
  const price = amount === undefined ? "" : `${formatCurrency(amount)} (excl. GST)`;

  if (outcome === "AWAITING_ACCEPTANCE") {
    return (
      <div className="mt-4 rounded-md border border-primary p-4 text-sm">
        <p className="font-semibold">
          {builder} has offered you this package at {price}
        </p>
        {sinceQuote.length > 0 && (
          <p className="mt-1">
            {addendaNames(sinceQuote)} {sinceQuote.length === 1 ? "was" : "were"} issued after your
            price. Read before answering:{" "}
            {sinceQuote.map((addendum) => (
              // Jumps to that addendum inside the box above, which the browser opens.
              <a key={addendum.id} href={`#addendum-${packageId}-${addendum.number}`} className="mr-2 underline">
                Addendum {addendum.number}
              </a>
            ))}
          </p>
        )}
        <ActionForm action={respondToAward} className="mt-3 flex flex-col gap-2">
          <input type="hidden" name="awardId" value={awardId} />
          <label className="flex items-center gap-2">
            <input type="radio" name="answer" value="accept" required />
            <span className="font-medium">Accept at this price</span>
          </label>
          <label className="flex items-center gap-2">
            <input type="radio" name="answer" value="decline" required />
            <span className="font-medium">Decline</span>
          </label>
          <div className="mt-1 flex items-center gap-3">
            <button type="submit" className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground">
              Send answer
            </button>
            <span className="text-muted">Your answer can&apos;t be changed.</span>
          </div>
        </ActionForm>
      </div>
    );
  }

  return (
    <div className="mt-4 rounded-md border border-border bg-surface-muted p-4 text-sm">
      <p className="font-semibold">
        {outcomeLabels[outcome]}
        {outcome === "AWARDED" && ` to you at ${price}`}
      </p>
      {outcome === "DECLINED" && <p className="mt-1 text-muted">You declined this package.</p>}
      {outcome === "AWARD_WITHDRAWN" && (
        <p className="mt-1 text-muted">{builder} withdrew this award. Contact them if you have questions.</p>
      )}
      {outcome === "NOT_SELECTED" && (
        <p className="mt-1 text-muted">{builder} awarded this package to another company.</p>
      )}
      {(outcome === "AWARDED" || outcome === "AWARD_WITHDRAWN") && contact && (
        <div className="mt-2">
          <ContactDetails contact={contact} />
        </div>
      )}
    </div>
  );
}
