import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AddendumList } from "@/components/AddendumList";
import { Badge } from "@/components/Badge";
import { ContactDetails } from "@/components/ContactDetails";
import { DocumentList } from "@/components/DocumentList";
import { TradePackageCard } from "@/components/TradePackageCard";
import { SubcontractorQuestions } from "@/components/questions/SubcontractorQuestions";
import { SaveTenderButton } from "@/components/SaveTenderButton";
import { SiteHeader } from "@/components/SiteHeader";
import { SubcontractorSummary } from "@/components/SubcontractorSummary";
import { TenderStatusBadge } from "@/components/TenderStatusBadge";
import { TenderTabs } from "@/components/TenderTabs";
import {
  categoryLabels,
  formatDateTime,
  formatValueRange,
} from "@/lib/format";
import { firstValue } from "@/lib/search-params";
import { addendaForPackage, getAddenda } from "@/lib/addenda";
import { getCurrentSubcontractorId } from "@/lib/current-organisation";
import {
  getSubcontractorActivity,
  isInvitedToAnyPackage,
} from "@/lib/subcontractor-activity";
import { getDocumentsForTender } from "@/lib/documents";
import { getQuestions } from "@/lib/questions/queries";
import { getQuotesByPackage } from "@/lib/quotes/queries";
import { getMyResults } from "@/lib/results";
import {
  closingText,
  getTenderById,
  shownTenderStatus,
  showsDocumentChange,
} from "@/lib/tenders";

export const metadata = {
  title: "Tender | TenderFlow",
};

export default function TenderDetailPage({
  params,
  searchParams,
}: PageProps<"/tenders/[tenderId]">) {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-4xl flex-1 px-6 py-10">
        <Link
          href="/tenders"
          className="text-sm text-muted hover:text-foreground"
        >
          ← Back to noticeboard
        </Link>

        {/* The URL's [tenderId] is only known per request, so it is read inside Suspense. */}
        <Suspense fallback={<p className="mt-8 text-muted">Loading tender…</p>}>
          <TenderDetail params={params} searchParams={searchParams} />
        </Suspense>
      </main>
    </>
  );
}

async function TenderDetail({ params, searchParams }: PageProps<"/tenders/[tenderId]">) {
  const { tenderId } = await params; // e.g. "30000000-0000-4000-8000-000000000001"
  const tender = await getTenderById(tenderId);

  // Unknown id, or a draft: show the 404 page.
  if (!tender) notFound();

  const { project, headContractor, tradePackages } = tender;

  const subcontractorId = await getCurrentSubcontractorId();
  const activity = await getSubcontractorActivity(subcontractorId);

  // A quote can only exist for a package the organisation is tracking. Ask for all of those,
  // whatever the status: a "Not quoting" package can still have earlier quotes to show.
  const trackedPackageIds = tradePackages
    .filter((pkg) => activity.trackingByPackageId.has(pkg.id))
    .map((pkg) => pkg.id);
  const quotesByPackageId = await getQuotesByPackage(subcontractorId, trackedPackageIds);
  const results = await getMyResults();
  const documents = await getDocumentsForTender(tender.id);
  // Only the issued ones: this page never shows a draft, even to its owner.
  const { issued: addenda } = await getAddenda(tender.id);
  const questions = await getQuestions(tender.id);
  const saved = activity.savedTenderIds.has(tender.id);
  const invited = isInvitedToAnyPackage(tradePackages, activity);

  // Reading the clock is fine here: this renders per request.
  // eslint-disable-next-line react-hooks/purity
  const now = Date.now();
  const shownStatus = shownTenderStatus(tender, now);
  // Issuing an addendum stamps its packages with the same time as the addendum itself. Such
  // a change is already explained by the addendum, so only others (a withdrawal, say) warn.
  const changedOutsideAddenda = (pkg: (typeof tradePackages)[number]) =>
    showsDocumentChange(tender, pkg) &&
    !addendaForPackage(addenda, pkg.id).some((a) => a.issuedAt === pkg.documentsChangedAt);
  // ISO date-times in the same format sort as text, so the last one is the newest.
  const changed = tradePackages.filter(changedOutsideAddenda);
  const lastChange = changed.map((pkg) => pkg.documentsChangedAt!).sort().at(-1);

  // Questions only has a tab while there is something to read or ask.
  const canAsk = tender.status === "OPEN" && Date.parse(tender.closesAt) > now;
  const tabs = [
    { tab: "packages", label: `Packages (${tradePackages.length})` },
    { tab: "about", label: "About" },
    { tab: "documents", label: `Documents (${documents.tenderWide.length})` },
    { tab: "addenda", label: `Addenda (${addenda.length})` },
    ...(canAsk || questions.length > 0 ? [{ tab: "questions", label: `Questions (${questions.length})` }] : []),
  ];
  // The address can be typed by anyone, so anything unknown shows the first tab.
  const wanted = firstValue((await searchParams).tab);
  const tab = tabs.find((item) => item.tab === wanted)?.tab ?? "packages";

  return (
    <>
      {/* Phones stack the badges under the name. */}
      <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
        <div>
          <h1 className="text-3xl font-bold">{project.name}</h1>
          <p className="mt-1 text-muted">
            {headContractor.name} · {project.suburb}, {project.state} · {categoryLabels[project.category]} ·{" "}
            {formatValueRange(project.estimatedValueMin, project.estimatedValueMax)}
          </p>
        </div>
        <div className="flex shrink-0 flex-col gap-3 sm:items-end">
          <div className="flex flex-wrap gap-2 sm:justify-end">
            {invited && (
              <Badge className="bg-status-invited-bg text-status-invited-fg">
                Invited by {headContractor.name}
              </Badge>
            )}
            {saved && <Badge className="bg-status-saved-bg text-status-saved-fg">Saved</Badge>}
            <TenderStatusBadge status={shownStatus} />
          </div>
          <div><SaveTenderButton tenderId={tender.id} saved={saved} /></div>
        </div>
      </div>

      {tender.status === "CANCELLED" && (
        <p className="mt-6 rounded-card border border-border bg-status-closing-bg p-4 text-sm font-medium text-status-closing-fg">
          {headContractor.name} cancelled this tender. It will not go ahead. Any quotes you sent
          are kept here as a record.
        </p>
      )}

      {lastChange && (
        <p className="mt-6 rounded-card border border-border bg-status-closing-bg p-4 text-sm font-medium text-status-closing-fg">
          Documents changed on {formatDateTime(lastChange)} for:{" "}
          {changed.map((pkg) => pkg.name).join(", ")}. A document may have been added, revised or
          withdrawn, so check you have the latest before quoting.
        </p>
      )}

      <SubcontractorSummary tender={tender} now={now} activity={activity} addenda={addenda} />
      <TenderTabs path={`/tenders/${tender.id}`} current={tab} tabs={tabs} />

      {tab === "about" && (
      <>
      <section className="mt-6 rounded-card border border-border bg-surface p-6">
        <h2 className="text-lg font-semibold">About the project</h2>
        <p className="mt-2 text-muted">{project.description}</p>

        <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-4 text-sm sm:grid-cols-4">
          <div>
            <dt className="text-muted">Location</dt>
            <dd className="font-medium">
              {project.suburb}, {project.state}
            </dd>
          </div>
          <div>
            <dt className="text-muted">Type</dt>
            <dd className="font-medium">{categoryLabels[project.category]}</dd>
          </div>
          <div>
            <dt className="text-muted">Estimated value</dt>
            <dd className="font-medium">
              {formatValueRange(
                project.estimatedValueMin,
                project.estimatedValueMax,
              )}
            </dd>
          </div>
          <div>
            <dt className="text-muted">Head contractor</dt>
            <dd className="font-medium">{headContractor.name}</dd>
          </div>
        </dl>
      </section>

      <section className="mt-6 rounded-card border border-border bg-surface p-6">
        <h2 className="text-lg font-semibold">Important dates</h2>
        <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-muted">
              {shownStatus === "UPCOMING" ? "Tender opens" : "Tender opened"}
            </dt>
            <dd className="font-medium">{formatDateTime(tender.opensAt)}</dd>
          </div>
          <div>
            <dt className="text-muted">Tender closes</dt>
            <dd className="font-medium">{closingText(tender, now, formatDateTime)}</dd>
            {tender.extendedAt && tender.status !== "CANCELLED" && (
              <dd className="text-xs font-medium text-status-closing-fg">
                Extended {formatDateTime(tender.extendedAt)}
              </dd>
            )}
          </div>
        </dl>
      </section>

      {tender.contact && (
        <section className="mt-6 rounded-card border border-border bg-surface p-6">
          <h2 className="text-lg font-semibold">Contact</h2>
          <div className="mt-3">
            <ContactDetails contact={tender.contact} />
          </div>
        </section>
      )}

      </>
      )}

      {tab === "addenda" && (
        <section className="mt-6">
          <h2 className="text-lg font-semibold">Addenda ({addenda.length})</h2>
          <div className="mt-3">
            {addenda.length > 0 ? (
              <AddendumList addenda={addenda} packages={tradePackages} files={documents.byAddendumId} currentRevisionIds={documents.currentRevisionIds} />
            ) : (
              <p className="text-sm text-muted">No addenda have been issued.</p>
            )}
          </div>
        </section>
      )}

      {tab === "documents" && (
      <section className="mt-6">
        <h2 className="text-lg font-semibold">
          Tender documents ({documents.tenderWide.length})
        </h2>
        <div className="mt-3">
          {documents.tenderWide.length > 0 ? (
            <DocumentList documents={documents.tenderWide} />
          ) : (
            <p className="text-sm text-muted">
              No tender-wide documents have been published yet.
            </p>
          )}
        </div>
        <p className="mt-2 text-sm text-muted">
          Documents for one trade are inside its package, on the Packages tab.
        </p>
      </section>
      )}

      {tab === "packages" && (
      <section className="mt-6">
        <h2 className="text-lg font-semibold">
          Trade packages ({tradePackages.length})
        </h2>
        <p className="mt-1 text-sm text-muted">
          {headContractor.name} can see your company&apos;s name and response when you show interest,
          quote or decline. Saved tenders and draft quotes stay private.
        </p>
        <ul className="mt-3 flex flex-col gap-3">
          {tradePackages.map((pkg) => (
            <TradePackageCard
              key={pkg.id}
              pkg={pkg}
              tender={tender}
              activity={activity}
              quotes={quotesByPackageId.get(pkg.id) ?? []}
              result={results.get(pkg.id)}
              addenda={addenda}
              documents={documents}
              shownStatus={shownStatus}
              documentsChanged={changedOutsideAddenda(pkg)}
              now={now}
            />
          ))}
        </ul>
      </section>
      )}

      {tab === "questions" && (
        <SubcontractorQuestions
          tenderId={tender.id}
          packages={tradePackages}
          questions={questions}
          canAsk={canAsk}
          builder={headContractor.name}
        />
      )}
    </>
  );
}
