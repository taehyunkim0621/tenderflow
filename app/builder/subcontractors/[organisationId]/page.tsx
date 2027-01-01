import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge } from "@/components/Badge";
import { CompanyNotes } from "@/components/directory/CompanyNotes";
import { AwardReview } from "@/components/directory/AwardReview";
import { trackingStyles } from "@/components/PackageActivityBadge";
import { SiteHeader } from "@/components/SiteHeader";
import { getCompanyHistory, getCompanyNotes, getCompanyRecord, scoreText, type HistoryEntry, type HistoryResult } from "@/lib/company-records";
import { getCurrentHeadContractor } from "@/lib/current-organisation";
import { formatCurrency, tradeLabels } from "@/lib/format";

export const metadata = {
  title: "Subcontractor | TenderFlow",
};

const resultBadges: Record<HistoryResult, { label: string; className: string }> = {
  AWARDED: { label: "Awarded", className: "bg-primary text-primary-foreground" },
  AWAITING_ACCEPTANCE: { label: "Waiting for them", className: "bg-status-closing-bg text-status-closing-fg" },
  DECLINED: { label: "Declined", className: "bg-status-not-quoting-bg text-status-not-quoting-fg" },
  WITHDRAWN: { label: "Withdrawn", className: "bg-status-not-quoting-bg text-status-not-quoting-fg" },
  NOT_SELECTED: { label: "Not selected", className: "bg-status-not-quoting-bg text-status-not-quoting-fg" },
};

// One label per line: the result if there is one, else how far they got.
function badge(entry: HistoryEntry) {
  if (entry.result) return resultBadges[entry.result];
  if (entry.status) return trackingStyles[entry.status];
  return { label: "Invited", className: "bg-status-invited-bg text-status-invited-fg" };
}

export default function CompanyPage({ params }: PageProps<"/builder/subcontractors/[organisationId]">) {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-4xl flex-1 px-6 py-10">
        <Link href="/builder/subcontractors" className="text-sm text-muted hover:text-foreground">
          ← My subcontractors
        </Link>
        <Suspense fallback={<p className="mt-8 text-muted">Loading…</p>}>
          <CompanyContent params={params} />
        </Suspense>
      </main>
    </>
  );
}

async function CompanyContent({ params }: { params: PageProps<"/builder/subcontractors/[organisationId]">["params"] }) {
  const { organisationId } = await params;
  await getCurrentHeadContractor(); // subcontractors are sent away
  const company = await getCompanyRecord(organisationId);
  if (!company) notFound(); // unknown, or nothing to do with this builder
  const [history, notes] = await Promise.all([
    getCompanyHistory(organisationId),
    getCompanyNotes(organisationId),
  ]);

  return (
    <>
      <h1 className="mt-4 text-3xl font-bold">{company.name}</h1>
      {company.trades.length > 0 && (
        <p className="mt-1 text-muted">
          {company.trades.map((trade) => tradeLabels[trade]).join(", ")} · Works in {company.states.join(", ")}
        </p>
      )}
      {company.description && <p className="mt-3 text-muted">{company.description}</p>}
      {(company.email || company.phone) && (
        <p className="mt-2 flex flex-wrap gap-x-4 text-sm">
          {company.email && <a href={`mailto:${company.email}`} className="text-primary underline">{company.email}</a>}
          {company.phone && <span>{company.phone}</span>}
        </p>
      )}

      {company.rating && (
        <p className="mt-3 font-semibold">
          <span aria-hidden className="text-amber-500">★ </span>
          Average {scoreText(company.rating, company.rated)}
        </p>
      )}
      <p className="mt-6 text-sm text-muted">Only your company sees your ratings and notes.</p>

      <section className="mt-3 rounded-card border border-border bg-surface p-6">
        <h2 className="text-lg font-semibold">History with you</h2>
        {history.length === 0 ? (
          <p className="mt-2 text-sm text-muted">Nothing yet: you have not dealt with this company.</p>
        ) : (
          <ul className="mt-2 divide-y divide-border text-sm">
            {history.map((entry) => (
              <li key={entry.packageId} className="flex flex-wrap items-center gap-3 py-3">
                <span className="grow">
                  <Link href={`/builder/tenders/${entry.tenderId}`} className="font-medium hover:underline">
                    {entry.projectName}
                  </Link>
                  <span className="block text-muted">{entry.packageName}</span>
                </span>
                {entry.quoted && (
                  <span className={entry.amount === undefined ? "text-muted" : "font-semibold"}>
                    {entry.amount === undefined ? "Price in their files" : formatCurrency(entry.amount)}
                  </span>
                )}
                <Badge className={badge(entry).className}>{badge(entry).label}</Badge>
                {entry.awardId && <AwardReview awardId={entry.awardId} entry={entry} />}
              </li>
            ))}
          </ul>
        )}
      </section>

      <CompanyNotes organisationId={organisationId} notes={notes} />
    </>
  );
}
