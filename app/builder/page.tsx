import { Suspense } from "react";
import Link from "next/link";
import { SiteHeader } from "@/components/SiteHeader";
import { DashboardList, type DashboardTender } from "@/components/builder/DashboardList";
import { SummaryBoxes } from "@/components/SummaryBoxes";
import { getOwnTenders } from "@/lib/builder/queries";
import { getCurrentHeadContractor } from "@/lib/current-organisation";
import { getQuestions } from "@/lib/questions/queries";
import { currentQuotes } from "@/lib/quotes/current";
import { getReceivedQuotes } from "@/lib/quotes/received";
import { primaryClass } from "@/components/styles";

export const metadata = {
  title: "Dashboard | TenderFlow",
};

export default function BuilderPage() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-4xl flex-1 px-6 py-10">
        <h1 className="text-3xl font-bold">Dashboard</h1>
        <Suspense fallback={<p className="mt-8 text-muted">Loading…</p>}>
          <BuilderContent />
        </Suspense>
      </main>
    </>
  );
}

async function BuilderContent() {
  const company = await getCurrentHeadContractor(); // subcontractors are sent away
  const own = await getOwnTenders(company.id);
  // Reading the clock is fine here: this renders per request.
  // eslint-disable-next-line react-hooks/purity
  const now = Date.now();

  // Two lookups for each published tender. Fine for the handful a builder has; if the list
  // grows, one database function could return all the counts at once.
  const tenders: DashboardTender[] = await Promise.all(
    own.map(async (tender) => {
      if (tender.status === "DRAFT") return { ...tender, quoteCount: 0, waitingQuestions: 0 };
      const [quotes, questions] = await Promise.all([getReceivedQuotes(tender.id), getQuestions(tender.id)]);
      const live = tender.status === "OPEN" && Date.parse(tender.closesAt) > now;
      return {
        ...tender,
        quoteCount: currentQuotes(quotes).length,
        waitingQuestions: live ? questions.filter((question) => !question.answer).length : 0,
      };
    }),
  );
  const drafts = tenders.filter((tender) => tender.status === "DRAFT");
  // "Open" includes tenders that have not started yet.
  const open = tenders.filter((tender) => tender.status === "OPEN" && Date.parse(tender.closesAt) > now);
  const finished = tenders.filter((tender) => !drafts.includes(tender) && !open.includes(tender));
  const closingThisWeek = open.filter((tender) => Date.parse(tender.closesAt) - now <= 7 * 24 * 60 * 60 * 1000).length;

  return (
    <>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
        <p className="text-muted">{company.name}</p>
        <Link href="/builder/tenders/new" className={primaryClass}>New tender</Link>
      </div>

      {tenders.length === 0 ? (
        <p className="mt-8 rounded-card border border-border bg-surface p-6 text-center text-muted">
          You have no tenders yet.{" "}
          <Link href="/builder/tenders/new" className="font-medium text-primary underline">
            Create your first tender
          </Link>
        </p>
      ) : (
        <>
          <SummaryBoxes
            boxes={[
              { label: "Open tenders", value: open.length, note: `${drafts.length} ${drafts.length === 1 ? "draft" : "drafts"}` },
              { label: "Closing this week", value: closingThisWeek, note: "in the next 7 days" },
              { label: "Quotes received", value: sum(open, "quoteCount"), note: "on open tenders" },
              { label: "Questions to answer", value: sum(open, "waitingQuestions"), note: "on open tenders" },
            ]}
          />
          <DashboardList title="Open" tenders={open} now={now} />
          <DashboardList title="Drafts" tenders={drafts} now={now} />
          <DashboardList title="Closed and cancelled" tenders={finished} now={now} />
        </>
      )}
    </>
  );
}

const sum = (tenders: DashboardTender[], field: "quoteCount" | "waitingQuestions") =>
  tenders.reduce((total, tender) => total + tender[field], 0);
