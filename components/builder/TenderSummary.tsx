import { SummaryBoxes } from "@/components/SummaryBoxes";
import { formatDate, timeLeft } from "@/lib/format";
import { currentQuotes } from "@/lib/quotes/current";
import type { ReceivedQuote } from "@/lib/quotes/received";
import type { TenderWithDetails } from "@/lib/tenders";

// The four boxes at the top of a published tender: where things stand.
export function TenderSummary({ tender, now, quotes, chosenCount, waitingQuestions }: {
  tender: TenderWithDetails;
  now: number;
  quotes: ReceivedQuote[]; // every version
  chosenCount: number;
  waitingQuestions: number;
}) {
  const current = currentQuotes(quotes);
  const companies = new Set(current.map((quote) => quote.organisationId)).size;

  const closed = tender.status !== "OPEN" || Date.parse(tender.closesAt) <= now;

  const boxes = [
    {
      label: closed ? "Closing" : "Closes in",
      value: tender.status === "CANCELLED" ? "Cancelled" : closed ? "Closed" : timeLeft(tender.closesAt, now),
      // A tender closed early still has its later planned date, which would mislead.
      note: tender.status === "CANCELLED" || (closed && Date.parse(tender.closesAt) > now) ? "" : formatDate(tender.closesAt),
    },
    { label: "Quotes received", value: current.length, note: `from ${companies} ${companies === 1 ? "company" : "companies"}` },
    { label: "Chosen for your bid", value: `${chosenCount} of ${tender.tradePackages.length}`, note: tender.tradePackages.length === 1 ? "package" : "packages" },
    { label: "Questions to answer", value: waitingQuestions, note: waitingQuestions === 0 ? "none waiting" : "see Questions" },
  ];

  return <SummaryBoxes boxes={boxes} />;
}
