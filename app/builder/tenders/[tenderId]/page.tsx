import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/ActionForm";
import { AddendaSection } from "@/components/builder/AddendaSection";
import { BuilderQuestions } from "@/components/questions/BuilderQuestions";
import { ContactForm } from "@/components/builder/ContactForm";
import { DocumentControls } from "@/components/builder/DocumentControls";
import { LifecycleSection } from "@/components/builder/LifecycleSection";
import { PackageDocuments } from "@/components/builder/PackageDocuments";
import { PackageCompanies } from "@/components/builder/PackageCompanies";
import { PackageQuotes } from "@/components/builder/PackageQuotes";
import { UploadDocumentForm } from "@/components/builder/UploadDocumentForm";
import { DocumentList } from "@/components/DocumentList";
import {
  buttonClass,
  Field,
  PackageFields,
  primaryClass,
  ProjectFields,
  TenderTimeFields,
} from "@/components/builder/fields";
import { ContactDetails } from "@/components/ContactDetails";
import { SiteHeader } from "@/components/SiteHeader";
import { TenderStatusBadge } from "@/components/TenderStatusBadge";
import {
  deletePackage,
  deleteTender,
  editPublishedPackage,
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
  tradeLabels,
} from "@/lib/format";
import { shownTenderStatus } from "@/lib/tenders";

export const metadata = {
  title: "Tender | TenderFlow",
};

const cardClass = "mt-6 rounded-card border border-border bg-surface p-6";
const summaryClass = "cursor-pointer text-sm text-muted hover:text-foreground";

export default function BuilderTenderPage({ params }: PageProps<"/builder/tenders/[tenderId]">) {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-4xl flex-1 px-6 py-10">
        <Link href="/builder" className="text-sm text-muted hover:text-foreground">← Back to dashboard</Link>
        <Suspense fallback={<p className="mt-8 text-muted">Loading tender…</p>}>
          <TenderContent params={params} />
        </Suspense>
      </main>
    </>
  );
}

async function TenderContent({ params }: { params: PageProps<"/builder/tenders/[tenderId]">["params"] }) {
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

  return (
    <>
      <div className="mt-6 flex items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold">{project.name}</h1>
          <p className="mt-1 text-muted">
            {project.suburb}, {project.state} · {categoryLabels[project.category]} ·{" "}
            {formatValueRange(project.estimatedValueMin, project.estimatedValueMax)}
          </p>
        </div>
        <TenderStatusBadge status={shownTenderStatus(tender, now)} />
      </div>
      {project.description && <p className="mt-3 text-muted">{project.description}</p>}
      {createdBy && <p className="mt-2 text-sm text-muted">Created by {createdBy}</p>}

      {canEditProject && (
        <details className="mt-3">
          <summary className={summaryClass}>Edit project details</summary>
          <div className={cardClass}>
            {/* key: new fields when the record changes, so they match "updatedAt". */}
            <ActionForm resetKey={versions.project} success="Project saved." action={updateProject} className="flex flex-col gap-3">
              <input type="hidden" name="updatedAt" value={versions.project} />
              <input type="hidden" name="projectId" value={project.id} />
              <ProjectFields project={project} />
              <div><button type="submit" className={buttonClass}>Save project</button></div>
            </ActionForm>
          </div>
        </details>
      )}

      <section className={cardClass}>
        <h2 className="text-lg font-semibold">Dates and budget</h2>
        {isDraft ? (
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
        ) : (
          <>
            <p className="mt-3 text-sm">
              {Date.parse(tender.opensAt) > now ? "Opens" : "Opened"} {formatDateTime(tender.opensAt)}.{" "}
              {tender.status === "CANCELLED"
                ? "This tender was cancelled."
                : isLive
                  ? `Closes ${formatDateTime(tender.closesAt)}.`
                  : Date.parse(tender.closesAt) > now
                    ? "Closed early by your company."
                    : `Closed ${formatDateTime(tender.closesAt)}.`}
              {!isLive && estimatedBudget !== undefined && ` Your budget: $${estimatedBudget.toLocaleString("en-AU")}.`}
            </p>
            {isLive && (
              <ActionForm resetKey={versions.tender} success="Budget saved." action={updateBudget} className="mt-3 flex flex-col gap-3">
                <input type="hidden" name="updatedAt" value={versions.tender} />
                <input type="hidden" name="tenderId" value={tender.id} />
                <Field label="Your budget, $ (private, optional)" name="budget" inputMode="numeric" defaultValue={estimatedBudget} />
                <div><button type="submit" className={buttonClass}>Save budget</button></div>
              </ActionForm>
            )}
          </>
        )}
      </section>

      <section className={cardClass}>
        <h2 className="text-lg font-semibold">Contact</h2>
        {tender.contact && <div className="mt-3"><ContactDetails contact={tender.contact} /></div>}
        {canEdit && (
          <ContactForm
            tenderId={tender.id}
            version={versions.tender}
            contacts={contacts}
            currentId={tender.contact?.id}
          />
        )}
      </section>

      <section className="mt-6">
        <h2 className="text-lg font-semibold">Trade packages ({tradePackages.length})</h2>
        <ul className="mt-3 flex flex-col gap-3">
          {tradePackages.map((pkg) => (
            <li key={pkg.id} className="rounded-card border border-border bg-surface p-5">
              <div className="flex items-start justify-between gap-4">
                <h3 className="font-semibold">{pkg.name}</h3>
                <span className="rounded-md bg-surface-muted px-2.5 py-1 text-xs font-medium">
                  {tradeLabels[pkg.trade]}
                </span>
              </div>
              {pkg.description && <p className="mt-2 text-sm text-muted">{pkg.description}</p>}
              <p className="mt-2 text-sm">
                <span className="text-muted">Quotes due: </span>
                <span className="font-medium">{formatDateTime(pkg.quoteDueAt)}</span>
              </p>
              <PackageDocuments
                own={documents.byPackageId.get(pkg.id) ?? []}
                tenderWide={documents.tenderWide}
                waiting={
                  documents.pending.filter(
                    (file) => file.packageIds.length === 0 || file.packageIds.includes(pkg.id),
                  ).length
                }
              />
              {!isDraft && <PackageQuotes addenda={addenda.issued} selection={selections.find((s) => s.packageId === pkg.id)} canSelect={tender.status !== "CANCELLED"} quotes={quotes.filter((q) => q.packageId === pkg.id)} />}
              {!isDraft && (
                <PackageCompanies
                  tenderId={tender.id}
                  packageId={pkg.id}
                  responses={responses.filter((r) => r.packageId === pkg.id)}
                  cancelled={tender.status === "CANCELLED"}
                  invitations={invitations.filter((i) => i.packageId === pkg.id)}
                  canInvite={isLive && Date.parse(pkg.quoteDueAt) > now}
                  canCancel={isLive}
                />
              )}
              {pkg.contentUpdatedAt && (
                <p className="mt-1 text-xs text-muted">Updated {formatDateTime(pkg.contentUpdatedAt)}</p>
              )}
              {isLive && Date.parse(pkg.quoteDueAt) > now && (
                <details className="mt-3">
                  <summary className={summaryClass}>Edit name and scope</summary>
                  <p className="mt-2 text-sm text-muted">
                    Subcontractors may already be pricing this. They will see it marked as updated.
                  </p>
                  <ActionForm resetKey={versions.packages.get(pkg.id)} success="Package saved." action={editPublishedPackage} className="mt-3 flex flex-col gap-3">
                    <input type="hidden" name="updatedAt" value={versions.packages.get(pkg.id)} />
                    <input type="hidden" name="tenderId" value={tender.id} />
                    <input type="hidden" name="packageId" value={pkg.id} />
                    <PackageFields pkg={pkg} wordingOnly />
                    <div><button type="submit" className={buttonClass}>Save wording</button></div>
                  </ActionForm>
                </details>
              )}
              {isDraft && (
                <div className="mt-3 flex flex-col gap-2">
                  <details>
                    <summary className={summaryClass}>Edit package</summary>
                    <ActionForm resetKey={versions.packages.get(pkg.id)} success="Package saved." action={savePackage} className="mt-3 flex flex-col gap-3">
                      <input type="hidden" name="updatedAt" value={versions.packages.get(pkg.id)} />
                      <input type="hidden" name="tenderId" value={tender.id} />
                      <input type="hidden" name="packageId" value={pkg.id} />
                      <PackageFields pkg={{ ...pkg, quoteDue: toMelbourneInput(pkg.quoteDueAt) }} />
                      <div><button type="submit" className={buttonClass}>Save package</button></div>
                    </ActionForm>
                  </details>
                  <details>
                    <summary className={summaryClass}>Remove package</summary>
                    <ActionForm action={deletePackage} className="mt-2">
                      <input type="hidden" name="tenderId" value={tender.id} />
                      <input type="hidden" name="packageId" value={pkg.id} />
                      <button type="submit" className={buttonClass}>Confirm remove</button>
                    </ActionForm>
                  </details>
                </div>
              )}
            </li>
          ))}
        </ul>

        {canEdit && (
          <div className={cardClass}>
            {/* Open to begin with only when there is nothing yet. */}
            <details open={tradePackages.length === 0}>
              <summary className={`inline-block cursor-pointer list-none ${buttonClass}`}>+ Add package</summary>
            {/* key: a new, empty form after a package has been added. */}
            <ActionForm resetKey={tradePackages.length} success="Package added." action={savePackage} className="mt-3 flex flex-col gap-3">
              <input type="hidden" name="tenderId" value={tender.id} />
              <PackageFields />
              <div><button type="submit" className={primaryClass}>Add package</button></div>
            </ActionForm>
            </details>
          </div>
        )}
      </section>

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
              ? "New files and revisions are added through a draft addendum, below."
              : "Documents cannot be added to a closed or cancelled tender."}
          </p>
        )}
      </section>

      {/* Before addenda, because an answer can lead to one. */}
      {!isDraft && <BuilderQuestions questions={questions} canAnswer={isLive} />}

      {!isDraft && (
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

      {!isDraft && tender.status !== "CANCELLED" && (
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

      {!isDraft && !isLive && tender.status !== "CANCELLED" && (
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

      {isDraft && (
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

      {(tender.status === "OPEN" || tender.status === "CLOSED") && company.role === "ADMIN" && (
        result ? (
          <p className="mt-6 text-sm text-muted">
            This tender has a recorded outcome, so it cannot be reopened or cancelled.
          </p>
        ) : (
          <LifecycleSection tender={tender} versions={versions} isLive={isLive} />
        )
      )}

      {/* Hidden from members; the database refuses them whatever the page shows. */}
      {isDraft && company.role === "ADMIN" && (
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
