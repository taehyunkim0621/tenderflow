import Link from "next/link";
import { ActionForm } from "@/components/ActionForm";
import { buttonClass, Field, fieldClass, primaryClass } from "@/components/builder/fields";
import { bidWarnings, type BidTotals } from "@/lib/bid-totals";
import type { Bid } from "@/lib/bids";
import { deleteOtherCost, saveBid, saveOtherCost } from "@/lib/builder/actions";
import { formatCurrency } from "@/lib/format";

const summaryClass = "cursor-pointer text-muted hover:text-foreground";
const cardClass = "mt-6 rounded-card border border-border bg-surface p-6 text-sm";

// Other costs, the price, and the wording for the client. The database checks every rule.
export function BidSections({ tenderId, bid, totals }: {
  tenderId: string;
  bid: Bid;
  totals: BidTotals;
}) {
  const tender = <input type="hidden" name="tenderId" value={tenderId} />;
  const warnings = bidWarnings(totals);

  return (
    <>
      <section className={cardClass}>
        <h2 className="text-lg font-semibold">Other costs</h2>
        <p className="mt-1 text-muted">
          What you will spend that no chosen quote covers, such as supervision or scaffolding.
        </p>
        {bid.otherCosts.length === 0 && <p className="mt-3 text-muted">None yet.</p>}
        <ul className="mt-2 divide-y divide-border">
          {bid.otherCosts.map((cost) => (
            <li key={cost.id} className="py-2">
              <div className="flex items-baseline justify-between gap-4">
                <span>{cost.description}</span>
                <span className="font-semibold">{formatCurrency(cost.amount)}</span>
              </div>
              <details className="mt-1">
                <summary className={summaryClass}>Edit or remove</summary>
                <ActionForm resetKey={cost.updatedAt} success="Cost saved." action={saveOtherCost} className="mt-2 flex flex-col gap-2">
                  {tender}
                  <input type="hidden" name="costId" value={cost.id} />
                  <input type="hidden" name="updatedAt" value={cost.updatedAt} />
                  <CostFields description={cost.description} amount={cost.amount} />
                  <div><button type="submit" className={buttonClass}>Save cost</button></div>
                </ActionForm>
                <ActionForm action={deleteOtherCost} className="mt-2">
                  {tender}
                  <input type="hidden" name="costId" value={cost.id} />
                  <button type="submit" className="text-xs underline">Remove this cost</button>
                </ActionForm>
              </details>
            </li>
          ))}
        </ul>
        <details className="mt-3">
          <summary className={`inline-block cursor-pointer list-none font-medium ${buttonClass}`}>
            + Add cost
          </summary>
          {/* resetKey: empty fields again once a cost has been added. */}
          <ActionForm resetKey={bid.otherCosts.length} success="Cost added." action={saveOtherCost} className="mt-3 flex flex-col gap-2">
            {tender}
            <CostFields />
            <div><button type="submit" className={buttonClass}>Add cost</button></div>
          </ActionForm>
        </details>
        <div className="mt-3 flex items-baseline justify-between gap-4 border-t border-border pt-3">
          <span className="font-semibold">Other costs total</span>
          <span className="text-lg font-bold">{formatCurrency(totals.otherTotal)}</span>
        </div>
      </section>

      <section className={cardClass}>
        <h2 className="text-lg font-semibold">Price</h2>
        <dl className="mt-3 flex flex-col gap-1">
          <Line label="Selected quotes" value={formatCurrency(totals.quotesTotal)} />
          <Line label="Other costs" value={formatCurrency(totals.otherTotal)} />
          <Line label="Total cost" value={formatCurrency(totals.costTotal)} />
        </dl>
        {/* One save function for the whole bid, so the wording goes along unchanged. */}
        <ActionForm resetKey={bid.savedAt} success="Margin saved." action={saveBid} className="mt-3 flex flex-wrap items-end gap-2">
          {tender}
          <input type="hidden" name="savedAt" value={bid.savedAt ?? ""} />
          <input type="hidden" name="inclusions" value={bid.inclusions} />
          <input type="hidden" name="exclusions" value={bid.exclusions} />
          <input type="hidden" name="notes" value={bid.notes} />
          <Field label="Margin, % added to total cost" name="margin" inputMode="decimal" defaultValue={bid.marginPercent} />
          <button type="submit" className={buttonClass}>Save margin</button>
        </ActionForm>
        <dl className="mt-3 flex flex-col gap-1 border-t border-border pt-3">
          <Line
            label={bid.marginPercent === undefined ? "Margin" : `Margin ${bid.marginPercent}%`}
            value={totals.margin === undefined ? "Not set" : formatCurrency(totals.margin)}
          />
          <div className="flex items-baseline justify-between gap-4 text-lg font-bold">
            <dt>Bid price (excl. GST)</dt>
            <dd>{totals.price === undefined ? "Set a margin" : formatCurrency(totals.price)}</dd>
          </div>
        </dl>
        {warnings.length > 0 && (
          <p className="mt-2 text-right font-medium text-status-closing-fg">
            Check before sending: {warnings.join(" · ")}
          </p>
        )}
      </section>

      <section className={cardClass}>
        <h2 className="text-lg font-semibold">Client submission</h2>
        <ActionForm resetKey={bid.savedAt} success="Wording saved." action={saveBid} className="mt-3 flex flex-col gap-3">
          {tender}
          <input type="hidden" name="savedAt" value={bid.savedAt ?? ""} />
          <input type="hidden" name="margin" value={bid.marginPercent ?? ""} />
          <Text label="Inclusions (the client sees this)" name="inclusions" value={bid.inclusions} />
          <Text label="Exclusions (the client sees this)" name="exclusions" value={bid.exclusions} />
          <Text label="Internal notes (never on the client page)" name="notes" value={bid.notes} />
          <div><button type="submit" className={buttonClass}>Save wording</button></div>
        </ActionForm>
        <div className="mt-4 flex flex-wrap gap-2 border-t border-border pt-4">
          <Link href={`/builder/tenders/${tenderId}/bid/client`} className={primaryClass}>
            Printable page for the client
          </Link>
          <Link href={`/builder/tenders/${tenderId}/bid/internal`} className={buttonClass}>
            Internal summary
          </Link>
        </div>
      </section>
    </>
  );
}

function CostFields({ description, amount }: { description?: string; amount?: number }) {
  return (
    <div className="grid gap-2 sm:grid-cols-[2fr_1fr]">
      <Field label="Description" name="description" required maxLength={200} defaultValue={description} />
      <Field label="Amount ($, excl. GST)" name="amount" required inputMode="decimal" defaultValue={amount} />
    </div>
  );
}

function Text({ label, name, value }: { label: string; name: string; value: string }) {
  return (
    <label className="block">
      <span className="mb-1 block text-muted">{label}</span>
      <textarea name={name} rows={3} maxLength={5000} defaultValue={value} className={fieldClass} />
    </label>
  );
}

function Line({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className="text-muted">{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}
