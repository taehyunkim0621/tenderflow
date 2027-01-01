import { formatDate } from "@/lib/format";
import type { ReceivedQuote } from "@/lib/quotes/received";
import type { TenderWithDetails } from "@/lib/tenders";

const DAY = 24 * 60 * 60 * 1000; // in milliseconds

// The four boxes at the top of a published tender: where things stand.
export function TenderSummary({ tender, now, quotes, chosenCount, waitingQuestions }: {
  tender: TenderWithDetails;
  now: number;
  quotes: ReceivedQuote[]; // every version, newest first
  chosenCount: number;
  waitingQuestions: number;
}) {
  // A company may have several versions for a package. Only the newest one counts.
  const newest = new Map<string, ReceivedQuote>();
  for (const quote of quotes) {
    const key = `${quote.packageId} ${quote.organisationId}`;
    if (!newest.has(key)) newest.set(key, quote);
  }
  const current = [...newest.values()].filter((quote) => quote.status === "SUBMITTED");
  const companies = new Set(current.map((quote) => quote.organisationId)).size;

  const days = Math.floor((Date.parse(tender.closesAt) - now) / DAY);
  const closed = tender.status !== "OPEN" || Date.parse(tender.closesAt) <= now;

  const boxes = [
    {
      label: closed ? "Closing" : "Closes in",
      value: tender.status === "CANCELLED" ? "Cancelled" : closed ? "Closed" : days < 1 ? "Under a day" : `${days} ${days === 1 ? "day" : "days"}`,
      // A tender closed early still has its later planned date, which would mislead.
      note: tender.status === "CANCELLED" || (closed && Date.parse(tender.closesAt) > now) ? "" : formatDate(tender.closesAt),
    },
    { label: "Quotes received", value: current.length, note: `from ${companies} ${companies === 1 ? "company" : "companies"}` },
    { label: "Chosen for your bid", value: `${chosenCount} of ${tender.tradePackages.length}`, note: tender.tradePackages.length === 1 ? "package" : "packages" },
    { label: "Questions to answer", value: waitingQuestions, note: waitingQuestions === 0 ? "none waiting" : "see Questions" },
  ];

  return (
    // <dl> is a list of name and value pairs. Two columns on a phone, four on wider screens.
    <dl className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
      {boxes.map((box) => (
        <div key={box.label} className="rounded-card border border-border bg-surface p-4 text-sm">
          <dt className="text-muted">{box.label}</dt>
          <dd className="text-2xl font-bold">{box.value}</dd>
          <dd>{box.note}</dd>
        </div>
      ))}
    </dl>
  );
}
