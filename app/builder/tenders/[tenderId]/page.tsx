import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/ActionForm";
import { AddendaSection } from "@/components/builder/AddendaSection";
import { BuilderQuestions } from "@/components/questions/BuilderQuestions";
import { ContactForm } from "@/components/builder/ContactForm";
import { DetailRow } from "@/components/builder/DetailRow";
import { NeedsAttention } from "@/components/builder/NeedsAttention";
import { DocumentControls } from "@/components/builder/DocumentControls";
import { LifecycleSection } from "@/components/builder/LifecycleSection";
import { TenderSummary } from "@/components/builder/TenderSummary";
import { TenderTabs } from "@/components/TenderTabs";
import { PackageCard } from "@/components/builder/PackageCard";
import { UploadDocumentForm } from "@/components/builder/UploadDocumentForm";
import { DocumentList } from "@/components/DocumentList";
import { Field, PackageFields, ProjectFields, TenderTimeFields } from "@/components/builder/fields";
import { SiteHeader } from "@/components/SiteHeader";
import { TenderStatusBadge } from "@/components/TenderStatusBadge";
import {
  deleteTender,
  publishTender,
  savePackage,
  updateBudget,
  updateProject,
  updateTender,
} from "@/lib/builder/actions";
import { getAddenda } from "@/lib/addenda";
import { getTenderResult } from "@/lib/awards";
import { getQuestions } from "@/lib/questions/queries";
import { getProposal } from "@/lib/proposals";
import { getSelections } from "@/lib/selections";
import { getOwnTender } from "@/lib/builder/queries";
import { getCurrentHeadContractor } from "@/lib/current-organisation";
import { getSentInvitations } from "@/lib/directory/invitations";
import { getPackageResponses } from "@/lib/directory/responses";
import { getReceivedQuotes } from "@/lib/quotes/received";
import { getDocumentsForTender } from "@/lib/documents";
import {
  categoryLabels,
  formatDate,
  formatDateTime,
  formatValueRange,
  toMelbourneInput,
} from "@/lib/format";
import { firstValue } from "@/lib/search-params";
import { shownTenderStatus } from "@/lib/tenders";
import { buttonClass, primaryClass, summaryClass } from "@/components/styles";

export const metadata = {
  title: "Tender | TenderFlow",
};

const cardClass = "mt-6 rounded-card border border-border bg-surface p-6";
const TENDER_TABS = ["overview", "packages", "documents", "questions", "addenda", "bid"] as const;
type TenderTab = (typeof TENDER_TABS)[number];
export default function BuilderTenderPage({ params, searchParams }: PageProps<"/builder/tenders/[tenderId]">) {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-4xl flex-1 px-6 py-10">
        <Link href="/builder" className="text-sm text-muted hover:text-foreground">← Back to dashboard</Link>
        <Suspense fallback={<p className="mt-8 text-muted">Loading tender…</p>}>
          <TenderContent params={params} searchParams={searchParams} />
        </Suspense>
      </main>
    </>
  );
}

async function TenderContent({ params, searchParams }: PageProps<"/builder/tenders/[tenderId]">) {
  const { tenderId } = await params;
  const company = await getCurrentHeadContractor();
  const own = await getOwnTender(company.id, tenderId);
  if (!own) notFound(); // unknown, or another builder's

  const { tender, estimatedBudget, canEditProject, createdBy, contacts, versions } = own;
  const { project, tradePackages } = tender;
  const documents = await getDocumentsForTender(tender.id);
  const questions = await getQuestions(tender.id);
  const [invitations, responses, quotes, addenda, selections, proposal, result] = await Promise.all([
    getSentInvitations(tender.id),
    getPackageResponses(tender.id),
    getReceivedQuotes(tender.id),
    getAddenda(tender.id),
    getSelections(tender.id),
    getProposal(tender.id),
    getTenderResult(tender.id),
  ]);
  const isDraft = tender.status === "DRAFT";
  const chosenCount = tradePackages.filter((pkg) =>
    selections.some((selection) => selection.packageId === pkg.id),
  ).length;
  // Reading the clock is fine here: this renders per request.
  // eslint-disable-next-line react-hooks/purity
  const now = Date.now();
  // Published and not yet closed: some things can still change.
  const isLive = tender.status === "OPEN" && Date.parse(tender.closesAt) > now;
  const canEdit = isDraft || isLive; // the database applies the same rule

  // What still stops publishing. The database checks the same things; this is to explain.
  const missing = [
    !tender.contact && "choose a contact person",
    tradePackages.length === 0 && "add a trade package",
    Date.parse(tender.closesAt) <= now && "move the closing time into the future",
    tradePackages.some((pkg) => Date.parse(pkg.quoteDueAt) <= now) &&
      "move every quote due time into the future",
  ].filter(Boolean);

  const hasBid = !isDraft && tender.status !== "CANCELLED";
  const waitingQuestions = questions.filter((question) => !question.answer).length;
  // A draft has no questions, addenda or bid yet.
  const labels: Record<TenderTab, string | false> = {
    overview: "Overview",
    packages: `Packages (${tradePackages.length})`,
    documents: `Documents (${documents.all.length})`,
    questions: !isDraft && `Questions (${questions.length})`,
    addenda: !isDraft && `Addenda (${addenda.issued.length})`,
    bid: hasBid && "Bid and proposal",
  };
  const tabs = TENDER_TABS.flatMap((tab) => (labels[tab] ? [{ tab, label: labels[tab] }] : []));
  // The address can be typed by anyone, so anything unknown shows the first tab.
  const wanted = firstValue((await searchParams).tab);
  const tab = tabs.find((item) => item.tab === wanted)?.tab ?? "overview";

  return (
    <>
      {/* Phones stack the status and button under the name. */}
      <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
        <div>
          <h1 className="text-3xl font-bold">{project.name}</h1>
          <p className="mt-1 text-muted">
            {project.suburb}, {project.state} · {categoryLabels[project.category]} ·{" "}
            {formatValueRange(project.estimatedValueMin, project.estimatedValueMax)}
          </p>
        </div>
        <div className="flex shrink-0 items-center justify-between gap-3 sm:flex-col sm:items-end">
          <TenderStatusBadge status={shownTenderStatus(tender, now)} />
          {hasBid && (
            <Link href={`/builder/tenders/${tender.id}/bid`} className={primaryClass}>
              Prepare your bid →
            </Link>
          )}
        </div>
      </div>
      {!isDraft && (
        <TenderSummary tender={tender} now={now} quotes={quotes} chosenCount={chosenCount} waitingQuestions={waitingQuestions} />
      )}
      <TenderTabs path={`/builder/tenders/${tender.id}`} current={tab} tabs={tabs} />

      {tab === "overview" && (
        <>
      {!isDraft && tender.status !== "CANCELLED" && (
        <NeedsAttention
          tender={tender}
          now={now}
          quotes={quotes}
          selections={selections}
          waitingQuestions={waitingQuestions}
          isLive={isLive}
          hasDraftAddendum={!!addenda.draft}
          proposalStarted={!!proposal.updatedAt}
          hasResult={!!result}
        />
      )}

      <section className={`${cardClass} text-sm`}>
        <h2 className="text-lg font-semibold">Details</h2>
        {project.description && <p className="mt-2 text-muted">{project.description}</p>}
        {createdBy && <p className="mt-1 text-xs text-muted">Created by {createdBy}</p>}
        <div className="mt-3 divide-y divide-border border-t border-border">
          {canEditProject && (
            <DetailRow label="Project" value={`${project.name}, ${project.suburb}`}>
            {/* key: new fields when the record changes, so they match "updatedAt". */}
            <ActionForm resetKey={versions.project} success="Project saved." action={updateProject} className="flex flex-col gap-3">
              <input type="hidden" name="updatedAt" value={versions.project} />
              <input type="hidden" name="projectId" value={project.id} />
              <ProjectFields project={project} />
              <div><button type="submit" className={buttonClass}>Save project</button></div>
            </ActionForm>
            </DetailRow>
          )}
          {isDraft ? (
            <DetailRow label="Dates and budget" value={`${formatDate(tender.opensAt)} to ${formatDate(tender.closesAt)}`}>
          <ActionForm resetKey={versions.tender} success="Tender saved." action={updateTender} className="mt-3 flex flex-col gap-3">
            <input type="hidden" name="updatedAt" value={versions.tender} />
            <input type="hidden" name="tenderId" value={tender.id} />
            <TenderTimeFields
              opens={toMelbourneInput(tender.opensAt)}
              closes={toMelbourneInput(tender.closesAt)}
              budget={estimatedBudget}
            />
            <div><button type="submit" className={buttonClass}>Save changes</button></div>
          </ActionForm>
            </DetailRow>
          ) : (
            <>
              <DetailRow
                label="Dates"
                value={`${Date.parse(tender.opensAt) > now ? "Opens" : "Opened"} ${formatDateTime(tender.opensAt)}. ${
                  tender.status === "CANCELLED"
                    ? "This tender was cancelled."
                    : isLive
                      ? `Closes ${formatDateTime(tender.closesAt)}.`
                      : Date.parse(tender.closesAt) > now
                        ? "Closed early by your company."
                        : `Closed ${formatDateTime(tender.closesAt)}.`
                }`}
              />
              <DetailRow
                label="Your budget (private)"
                value={estimatedBudget === undefined ? "Not set" : `$${estimatedBudget.toLocaleString("en-AU")}`}
              >
                {isLive && (
                  <ActionForm resetKey={versions.tender} success="Budget saved." action={updateBudget} className="flex flex-col gap-3">
                    <input type="hidden" name="updatedAt" value={versions.tender} />
                    <input type="hidden" name="tenderId" value={tender.id} />
                    <Field label="Your budget, $ (private, optional)" name="budget" inputMode="numeric" defaultValue={estimatedBudget} />
                    <div><button type="submit" className={buttonClass}>Save budget</button></div>
                  </ActionForm>
                )}
              </DetailRow>
            </>
          )}
          <DetailRow
            label="Contact"
            value={tender.contact
              ? [tender.contact.name, tender.contact.email, tender.contact.phone].filter(Boolean).join(" · ")
              : "Not chosen"}
          >
            {canEdit && (
              <ContactForm
                tenderId={tender.id}
                version={versions.tender}
                contacts={contacts}
                currentId={tender.contact?.id}
              />
            )}
          </DetailRow>
        </div>
      </section>
        </>
      )}

      {tab === "packages" && (
      <section className="relative mt-6">
        <h2 className="text-lg font-semibold">Trade packages ({tradePackages.length})</h2>
        {canEdit && (
          // Open to begin with only when there is nothing yet. The button sits beside the heading.
          <details open={tradePackages.length === 0}>
            <summary className={`absolute top-0 right-0 cursor-pointer list-none ${buttonClass}`}>+ Add package</summary>
            <div className="mt-3 rounded-card border border-border bg-surface p-5">
              {/* key: a new, empty form after a package has been added. */}
              <ActionForm resetKey={tradePackages.length} success="Package added." action={savePackage} className="flex flex-col gap-3">
                <input type="hidden" name="tenderId" value={tender.id} />
                <PackageFields />
                <div><button type="submit" className={primaryClass}>Add package</button></div>
              </ActionForm>
            </div>
          </details>
        )}
        <ul className="mt-3 flex flex-col gap-3">
          {tradePackages.map((pkg) => (
            <PackageCard
              key={pkg.id}
              pkg={pkg}
              tender={tender}
              version={versions.packages.get(pkg.id)}
              isDraft={isDraft}
              isLive={isLive}
              now={now}
              documents={documents}
              addenda={addenda.issued}
              selection={selections.find((s) => s.packageId === pkg.id)}
              quotes={quotes.filter((q) => q.packageId === pkg.id)}
              responses={responses.filter((r) => r.packageId === pkg.id)}
              invitations={invitations.filter((i) => i.packageId === pkg.id)}
            />
          ))}
        </ul>

      </section>
      )}

      {tab === "documents" && (
      <section className={cardClass}>
        <h2 className="text-lg font-semibold">Documents ({documents.all.length})</h2>
        {documents.all.length > 0 && (
          <div className="mt-3">
            <DocumentList
              documents={documents.all}
              controls={(doc) => (
                <DocumentControls
                  tenderId={tender.id}
                  doc={doc}
                  packages={tradePackages}
                  canEdit={canEdit}
                  canRevise={
                    isDraft ||
                    (!!addenda.draft && !documents.pending.some((file) => file.documentId === doc.id))
                  }
                  canDelete={isDraft}
                  canWithdraw={
                    company.role === "ADMIN" && (tender.status === "OPEN" || tender.status === "CLOSED")
                  }
                />
              )}
            />
          </div>
        )}
        {isDraft ? (
          <UploadDocumentForm tenderId={tender.id} packages={tradePackages} />
        ) : (
          <p className="mt-2 text-sm text-muted">
            {isLive
              ? "New files and revisions are added through a draft addendum, in the Addenda tab."
              : "Documents cannot be added to a closed or cancelled tender."}
          </p>
        )}
      </section>
      )}

      {tab === "questions" && <BuilderQuestions questions={questions} canAnswer={isLive} />}

      {tab === "addenda" && (
        <AddendaSection
          tenderId={tender.id}
          issued={addenda.issued}
          draft={addenda.draft}
          packages={tradePackages}
          files={documents.byAddendumId}
          pending={documents.pending}
          currentRevisionIds={documents.currentRevisionIds}
          isLive={isLive}
          isAdmin={company.role === "ADMIN"}
          now={now}
        />
      )}

      {tab === "bid" && (
        <>
          <section className={`${cardClass} flex flex-wrap items-center justify-between gap-4`}>
            <div>
              <h2 className="text-lg font-semibold">Your bid</h2>
              <p className="mt-1 text-sm text-muted">
                Your price. Quote chosen for {chosenCount} of {tradePackages.length}{" "}
                {tradePackages.length === 1 ? "package" : "packages"}.
              </p>
            </div>
            <Link href={`/builder/tenders/${tender.id}/bid`} className={primaryClass}>
              Prepare your bid →
            </Link>
          </section>
          <section className={`${cardClass} flex flex-wrap items-center justify-between gap-4`}>
            <div>
              <h2 className="text-lg font-semibold">Your proposal</h2>
              <p className="mt-1 text-sm text-muted">
                What your client reads.{" "}
                {proposal.updatedAt ? `Last saved ${formatDate(proposal.updatedAt)}.` : "Not started."}
              </p>
            </div>
            <Link href={`/builder/tenders/${tender.id}/proposal`} className={buttonClass}>
              Prepare your proposal →
            </Link>
          </section>
        </>
      )}

      {tab === "bid" && !isLive && (
        <section className={`${cardClass} flex flex-wrap items-center justify-between gap-4`}>
          <div>
            <h2 className="text-lg font-semibold">Outcome</h2>
            <p className="mt-1 text-sm text-muted">
              {!result
                ? "Waiting to hear."
                : result.result === "WON"
                  ? "Your tender was successful."
                  : "Your tender was unsuccessful."}
            </p>
          </div>
          <Link href={`/builder/tenders/${tender.id}/result`} className={buttonClass}>
            {!result ? "Record outcome →" : result.result === "WON" ? "Award packages →" : "View outcome →"}
          </Link>
        </section>
      )}

      {tab === "overview" && isDraft && (
        <section className={cardClass}>
          <h2 className="text-lg font-semibold">Publish</h2>
          {missing.length > 0 ? (
            <p className="mt-2 text-sm text-muted">Before publishing: {missing.join(", ")}.</p>
          ) : company.role !== "ADMIN" ? (
            <p className="mt-2 text-sm text-muted">Ready. An admin in your company can publish it.</p>
          ) : (
            <details className="mt-2">
              <summary className={summaryClass}>Publish this tender</summary>
              <p className="mt-2 text-sm text-muted">
                Subcontractors will see the project, dates, contact, trade packages and documents. Your budget
                stays private. A published tender cannot be unpublished or deleted: you can add
                packages and documents, change wording and the contact, and move times later, but not change
                trades.
              </p>
              <ActionForm action={publishTender} className="mt-3">
                <input type="hidden" name="tenderId" value={tender.id} />
                <input type="hidden" name="tenderVersion" value={versions.tender} />
                <input type="hidden" name="projectVersion" value={versions.project} />
                {[...versions.packages].map(([id, version]) => (
                  <input key={id} type="hidden" name="packageVersion" value={version} />
                ))}
                <button type="submit" className={primaryClass}>Confirm publish</button>
              </ActionForm>
            </details>
          )}
        </section>
      )}

      {tab === "overview" && (tender.status === "OPEN" || tender.status === "CLOSED") && company.role === "ADMIN" && (
        result ? (
          <p className="mt-6 text-sm text-muted">
            This tender has a recorded outcome, so it cannot be reopened or cancelled.
          </p>
        ) : (
          <LifecycleSection tender={tender} versions={versions} isLive={isLive} />
        )
      )}

      {/* Hidden from members; the database refuses them whatever the page shows. */}
      {tab === "overview" && isDraft && company.role === "ADMIN" && (
        <details className="mt-8">
          <summary className={summaryClass}>Delete this draft tender</summary>
          <p className="mt-2 text-sm text-muted">This removes its packages and documents too. It cannot be undone.</p>
          <ActionForm action={deleteTender} className="mt-2">
            <input type="hidden" name="tenderId" value={tender.id} />
            <button type="submit" className={buttonClass}>Confirm delete</button>
          </ActionForm>
        </details>
      )}
    </>
  );
}
