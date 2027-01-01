import Link from "next/link";
import { Badge } from "@/components/Badge";
import { TenderStatusBadge } from "@/components/TenderStatusBadge";
import type { OwnTender } from "@/lib/builder/queries";
import { formatDate, timeLeft } from "@/lib/format";
import { shownTenderStatus } from "@/lib/tenders";

export type DashboardTender = OwnTender & {
  quoteCount: number; // companies' current quotes
  waitingQuestions: number; // only counted while the tender can still answer them
};

// One group of tenders on the dashboard, such as "Open". Nothing is shown for an empty group.
export function DashboardList({ title, tenders, now }: {
  title: string;
  tenders: DashboardTender[];
  now: number;
}) {
  if (tenders.length === 0) return null;
  return (
    <section className="mt-8">
      <h2 className="text-lg font-semibold">{title} ({tenders.length})</h2>
      <ul className="mt-3 flex flex-col gap-3">
        {tenders.map((tender) => {
          const status = shownTenderStatus(tender, now);
          const isDraft = tender.status === "DRAFT";
          return (
            <li key={tender.id} className="flex flex-col gap-3 rounded-card border border-border bg-surface px-5 py-4 text-sm sm:flex-row sm:justify-between sm:gap-6">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <Link href={`/builder/tenders/${tender.id}`} className="text-lg font-semibold hover:underline">
                    {tender.projectName}
                  </Link>
                  {tender.waitingQuestions > 0 && (
                    <Link href={`/builder/tenders/${tender.id}?tab=questions`}>
                      <Badge className="bg-status-closing-bg text-status-closing-fg">
                        {tender.waitingQuestions === 1 ? "1 question" : `${tender.waitingQuestions} questions`} waiting
                      </Badge>
                    </Link>
                  )}
                </div>
                <p className="text-muted">
                  {tender.packageCount === 1 ? "1 package" : `${tender.packageCount} packages`}
                  {!isDraft && ` · ${tender.quoteCount === 1 ? "1 quote" : `${tender.quoteCount} quotes`}`}
                </p>
              </div>
              <div className="shrink-0 sm:text-right">
                {status === "OPEN" ? (
                  <>
                    <p className="text-xl font-bold">{timeLeft(tender.closesAt, now)} left</p>
                    <p className="text-muted">closes {formatDate(tender.closesAt)}</p>
                  </>
                ) : (
                  <>
                    <TenderStatusBadge status={status} />
                    <p className="mt-1 text-muted">
                      {isDraft || status === "UPCOMING"
                        ? `opens ${formatDate(tender.opensAt)}`
                        : `closing date ${formatDate(tender.closesAt)}`}
                    </p>
                  </>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
