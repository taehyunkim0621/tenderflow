import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AddendumList } from "@/components/AddendumList";
import { Badge } from "@/components/Badge";
import { ContactDetails } from "@/components/ContactDetails";
import { DocumentList } from "@/components/DocumentList";
import { PackageActivityBadge } from "@/components/PackageActivityBadge";
import { PackageAddenda } from "@/components/PackageAddenda";
import { PackageResponseForm } from "@/components/PackageResponseForm";
import { PackageResult } from "@/components/PackageResult";
import { SubcontractorQuestions } from "@/components/questions/SubcontractorQuestions";
import { QuotePanel } from "@/components/QuotePanel";
import { SaveTenderButton } from "@/components/SaveTenderButton";
import { SiteHeader } from "@/components/SiteHeader";
import { TenderStatusBadge } from "@/components/TenderStatusBadge";
import {
  categoryLabels,
  formatDateTime,
  formatValueRange,
  notQuotingReasonLabels,
  tradeLabels,
} from "@/lib/format";
import { addendaAfterQuote, addendaForPackage, getAddenda } from "@/lib/addenda";
import { currentQuote } from "@/lib/quotes/current";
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
  canRespondToPackage,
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
          <TenderDetail params={params} />
        </Suspense>
      </main>
    </>
  );
}

async function TenderDetail({
  params,
}: {
  params: PageProps<"/tenders/[tenderId]">["params"];
}) {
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

  return (
    <>
      <div className="mt-6 flex items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold">{project.name}</h1>
          <p className="mt-1 text-muted">Tendered by {headContractor.name}</p>
        </div>
        <div className="flex shrink-0 flex-wrap justify-end gap-2">
          {invited && (
            <Badge className="bg-status-invited-bg text-status-invited-fg">
              Invited by {headContractor.name}
            </Badge>
          )}
          {saved && <Badge className="bg-status-saved-bg text-status-saved-fg">Saved</Badge>}
          <TenderStatusBadge status={shownStatus} />
        </div>
      </div>
      <div className="mt-4">
        <SaveTenderButton tenderId={tender.id} saved={saved} />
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

      <section className="mt-8 rounded-card border border-border bg-surface p-6">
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

      {addenda.length > 0 && (
        <section className="mt-6">
          <h2 className="text-lg font-semibold">Addenda ({addenda.length})</h2>
          <div className="mt-3">
            <AddendumList addenda={addenda} packages={tradePackages} files={documents.byAddendumId} currentRevisionIds={documents.currentRevisionIds} />
          </div>
        </section>
      )}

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
      </section>

      <section className="mt-6">
        <h2 className="text-lg font-semibold">
          Trade packages ({tradePackages.length})
        </h2>
        <p className="mt-1 text-sm text-muted">
          {headContractor.name} can see your company&apos;s name and response when you show interest,
          quote or decline. Saved tenders and draft quotes stay private.
        </p>
        <ul className="mt-3 flex flex-col gap-3">
          {tradePackages.map((pkg) => {
            const tracking = activity.trackingByPackageId.get(pkg.id);
            const quotes = quotesByPackageId.get(pkg.id) ?? [];
            const sinceQuote = addendaAfterQuote(addenda, pkg.id, currentQuote(quotes));
            const result = results.get(pkg.id);
            return (
              <li
                key={pkg.id}
                className="rounded-card border border-border bg-surface p-5"
              >
                <div className="flex items-start justify-between gap-4">
                  <h3 className="font-semibold">{pkg.name}</h3>
                  <div className="flex shrink-0 items-center gap-2">
                    <PackageActivityBadge
                      invited={activity.invitedPackageIds.has(pkg.id)}
                      status={tracking?.status}
                    />
                    <span className="rounded-md bg-surface-muted px-2.5 py-1 text-xs font-medium">
                      {tradeLabels[pkg.trade]}
                    </span>
                  </div>
                </div>
                <p className="mt-2 text-sm text-muted">{pkg.description}</p>
                {result && (
                  <PackageResult
                    packageId={pkg.id}
                    result={result}
                    builder={headContractor.name}
                    contact={pkg.contact ?? tender.contact}
                    sinceQuote={sinceQuote}
                  />
                )}
                <PackageAddenda
                  packageId={pkg.id}
                  addenda={addendaForPackage(addenda, pkg.id)}
                  sinceQuote={sinceQuote}
                  files={documents.byAddendumId}
                  currentRevisionIds={documents.currentRevisionIds}
                />
                {changedOutsideAddenda(pkg) && (
                  <p className="mt-1 text-xs font-medium text-status-closing-fg">
                    Documents changed {formatDateTime(pkg.documentsChangedAt!)}
                  </p>
                )}
                {pkg.contentUpdatedAt && (
                  <p className="mt-1 text-xs font-medium text-status-closing-fg">
                    Updated {formatDateTime(pkg.contentUpdatedAt)}
                  </p>
                )}
                {tracking?.notQuotingReason && (
                  <p className="mt-2 text-sm">
                    <span className="text-muted">Reason for not quoting: </span>
                    <span className="font-medium">
                      {notQuotingReasonLabels[tracking.notQuotingReason]}
                    </span>
                  </p>
                )}
                <p className="mt-3 text-sm">
                  <span className="text-muted">Quotes due: </span>
                  <span className="font-medium">
                    {formatDateTime(pkg.quoteDueAt)}
                  </span>
                </p>
                {!canRespondToPackage(tender, pkg) && (
                  <p className="mt-1 text-sm text-muted">
                    {shownStatus === "UPCOMING"
                      ? "This package is not taking responses yet."
                      : "This package is no longer taking responses."}
                  </p>
                )}
                {/* Only shown when it is someone other than the tender's contact. */}
                {pkg.contact && pkg.contact.id !== tender.contact?.id && (
                  <div className="mt-3">
                    <p className="mb-1 text-sm text-muted">Contact for this package</p>
                    <ContactDetails contact={pkg.contact} />
                  </div>
                )}
                <div className="mt-3">
                  <PackageResponseForm
                    tradePackageId={pkg.id}
                    invited={activity.invitedPackageIds.has(pkg.id)}
                    status={tracking?.status}
                    canRespond={canRespondToPackage(tender, pkg)}
                    hasQuoteHistory={(quotesByPackageId.get(pkg.id) ?? []).length > 0}
                  />
                </div>
                {(documents.byPackageId.get(pkg.id) ?? []).length > 0 && (
                  <div className="mt-4 border-t border-border pt-4">
                    <h4 className="mb-2 text-sm font-semibold">Package documents</h4>
                    <DocumentList documents={documents.byPackageId.get(pkg.id) ?? []} />
                  </div>
                )}
                <QuotePanel
                  tradePackageId={pkg.id}
                  trackingStatus={tracking?.status}
                  quotes={quotes}
                  // Once there is an outcome, the "check your quote" warning has nothing to add.
                  sinceQuote={result ? [] : sinceQuote}
                  canRespond={canRespondToPackage(tender, pkg)}
                />
              </li>
            );
          })}
        </ul>
      </section>

      <SubcontractorQuestions
        tenderId={tender.id}
        packages={tradePackages}
        questions={questions}
        canAsk={tender.status === "OPEN" && Date.parse(tender.closesAt) > now}
        builder={headContractor.name}
      />
    </>
  );
}
