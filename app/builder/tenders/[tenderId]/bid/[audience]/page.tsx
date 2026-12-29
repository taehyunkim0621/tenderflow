import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PrintButton } from "@/components/builder/PrintButton";
import { getAddenda } from "@/lib/addenda";
import { bidWarnings, calculateBid } from "@/lib/bid-totals";
import { getBid } from "@/lib/bids";
import { getOwnTender } from "@/lib/builder/queries";
import { getCurrentHeadContractor } from "@/lib/current-organisation";
import { formatCurrency, formatDate } from "@/lib/format";
import { getReceivedQuotes } from "@/lib/quotes/received";
import { getSelections } from "@/lib/selections";

export const metadata = {
  title: "Bid summary | TenderFlow",
};

// /bid/client = what may be sent to the client. /bid/internal = everything.
export default function BidPage({ params }: PageProps<"/builder/tenders/[tenderId]/bid/[audience]">) {
  return (
    // White in dark mode too: this page is paper.
    <div className="min-h-screen flex-1 bg-white text-black">
      <main className="mx-auto max-w-3xl px-6 py-8 text-sm">
        <Suspense fallback={<p>Loading the summary…</p>}>
          <Summary params={params} />
        </Suspense>
      </main>
    </div>
  );
}

async function Summary({ params }: { params: PageProps<"/builder/tenders/[tenderId]/bid/[audience]">["params"] }) {
  const { tenderId, audience } = await params;
  if (audience !== "client" && audience !== "internal") notFound();
  const company = await getCurrentHeadContractor();
  const own = await getOwnTender(company.id, tenderId);
  if (!own || own.tender.status === "DRAFT" || own.tender.status === "CANCELLED") notFound();

  const { project, tradePackages } = own.tender;
  const [quotes, selections, addenda, bid] = await Promise.all([
    getReceivedQuotes(tenderId),
    getSelections(tenderId),
    getAddenda(tenderId),
    getBid(tenderId),
  ]);
  const totals = calculateBid({
    packages: tradePackages, quotes, selections, addenda: addenda.issued, bid,
  });
  const internal = audience === "internal";
  const warnings = bidWarnings(totals);

  return (
    <>
      {/* "print:hidden": on screen only, never on paper. */}
      <div className="mb-6 flex items-center justify-between gap-4 print:hidden">
        <Link href={`/builder/tenders/${tenderId}/bid`} className="underline">← Back to your bid</Link>
        <PrintButton />
      </div>
      {warnings.length > 0 && (
        <p className="mb-4 rounded-md border border-red-700 p-3 font-medium text-red-700 print:hidden">
          Check before sending: {warnings.join(" · ")}. This message is not printed.
        </p>
      )}

      {internal && <p className="font-bold uppercase">Internal. Do not send to the client.</p>}
      <h1 className="text-2xl font-bold">{internal ? "Bid summary" : "Tender submission"}</h1>
      <p className="mt-1">
        {project.name}, {project.suburb} {project.state}
        <br />
        {company.name} · {formatDate(new Date().toISOString())}
      </p>

      {internal && (
        <>
          <h2 className="mt-6 font-bold">Selected quotes</h2>
          <table className="mt-1 w-full">
            <tbody>
              {totals.rows.map(({ pkg, chosen }) => (
                <tr key={pkg.id} className="border-b border-gray-300">
                  <td className="py-1">{pkg.name}</td>
                  <td>
                    {chosen?.quote.companyName ?? "No quote chosen"}
                    {chosen && chosen.missedAddenda.length > 0 && " (not confirmed)"}
                    {chosen?.reason && <span className="block text-gray-600">{chosen.reason}</span>}
                  </td>
                  <td className="text-right">
                    {chosen?.price === undefined ? "–" : formatCurrency(chosen.price)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <h2 className="mt-6 font-bold">Other costs</h2>
          {bid.otherCosts.map((cost) => (
            <Row key={cost.id} label={cost.description} value={formatCurrency(cost.amount)} />
          ))}
          {bid.otherCosts.length === 0 && <p>None.</p>}
          <div className="mt-4 border-t border-black pt-1">
            <Row label="Total cost" value={formatCurrency(totals.costTotal)} />
            <Row
              label={bid.marginPercent === undefined ? "Margin" : `Margin ${bid.marginPercent}%`}
              value={totals.margin === undefined ? "Not set" : formatCurrency(totals.margin)}
            />
          </div>
        </>
      )}

      <h2 className="mt-6 font-bold">Price</h2>
      {totals.price === undefined ? (
        <p>No price yet: set a margin on the bid page (0% is allowed).</p>
      ) : (
        <>
          <Row label="Price excluding GST" value={formatCurrency(totals.price)} />
          <Row label="GST (10%)" value={formatCurrency(totals.gst!)} />
          <div className="border-t border-black pt-1 text-base font-bold">
            <Row label="Total including GST" value={formatCurrency(totals.priceWithGst!)} />
          </div>
        </>
      )}

      <Paragraph title="Inclusions" text={bid.inclusions} />
      <Paragraph title="Exclusions" text={bid.exclusions} />
      {internal && <Paragraph title="Internal notes" text={bid.notes} />}
    </>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <p className="flex justify-between gap-4 py-0.5">
      <span>{label}</span>
      <span>{value}</span>
    </p>
  );
}

function Paragraph({ title, text }: { title: string; text: string }) {
  if (!text) return null;
  return (
    <>
      <h2 className="mt-6 font-bold">{title}</h2>
      <p className="whitespace-pre-line">{text}</p>
    </>
  );
}
