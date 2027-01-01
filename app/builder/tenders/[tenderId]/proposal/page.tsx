import { Suspense, type ReactNode } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/ActionForm";
import { CreatePdfButton } from "@/components/builder/CreatePdfButton";
import { Field } from "@/components/builder/fields";
import { FormTabs } from "@/components/FormTabs";
import { ProposalChecks } from "@/components/builder/ProposalChecks";
import { ProposalFiles } from "@/components/builder/ProposalFiles";
import { TemplatePicker } from "@/components/builder/TemplatePicker";
import { SectionPicker } from "@/components/builder/SectionPicker";
import { SiteHeader } from "@/components/SiteHeader";
import { getAddenda } from "@/lib/addenda";
import { bidWarnings, calculateBid } from "@/lib/bid-totals";
import { getBid } from "@/lib/bids";
import { saveProposal } from "@/lib/builder/actions";
import { DEFAULT_BRAND_COLOUR } from "@/lib/brand";
import { getOwnTender } from "@/lib/builder/queries";
import { getCompanyDetails } from "@/lib/company";
import { companyDocumentLabels } from "@/lib/company-document-types";
import { getCompanyDocuments, type CompanyDocument } from "@/lib/company-documents";
import { getCurrentHeadContractor } from "@/lib/current-organisation";
import { formatCurrency, formatDate, formatDateTime } from "@/lib/format";
import type { ProposalFacts, ProposalFormValues } from "@/lib/proposal-checks";
import { proposalContent } from "@/lib/pdf/content";
import { getProposal, getProposalFiles } from "@/lib/proposals";
import { getReceivedQuotes } from "@/lib/quotes/received";
import { getSelections } from "@/lib/selections";
import { isTenderOpen } from "@/lib/tenders";
import { fieldClass, primaryClass } from "@/components/styles";

export const metadata = {
  title: "Your proposal | TenderFlow",
};

// Shown under something that is switched off. The "group-has-[...]" class next to it hides
// it again while that section is ticked: plain CSS, so it reacts at once. In these class names
// an underscore means a space, so PAST_PROJECTS is matched by how it starts ("^=").
const offNote = "mt-2 rounded-md bg-surface-muted px-3 py-2 text-muted";

const cardClass = "rounded-card border border-border bg-surface p-6 text-sm";

export default function ProposalPage({ params }: PageProps<"/builder/tenders/[tenderId]/proposal">) {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-4xl flex-1 px-6 py-10">
        <Suspense fallback={<p className="mt-8 text-muted">Loading your proposal…</p>}>
          <ProposalContent params={params} />
        </Suspense>
      </main>
    </>
  );
}

async function ProposalContent({ params }: { params: PageProps<"/builder/tenders/[tenderId]/proposal">["params"] }) {
  const { tenderId } = await params;
  const company = await getCurrentHeadContractor();
  const own = await getOwnTender(company.id, tenderId);
  if (!own || own.tender.status === "DRAFT" || own.tender.status === "CANCELLED") notFound();

  const [proposal, { profile, people, projects, branding }, documents, quotes, selections, addenda, bid, files] = await Promise.all([
    getProposal(tenderId),
    getCompanyDetails(company.id),
    getCompanyDocuments(company.id),
    getReceivedQuotes(tenderId),
    getSelections(tenderId),
    getAddenda(tenderId),
    getBid(tenderId),
    getProposalFiles(tenderId),
  ]);
  const totals = calculateBid({
    packages: own.tender.tradePackages, quotes, selections, addenda: addenda.issued, bid,
  });

  // A new proposal leaves out sections you have nothing for.
  if (!proposal.updatedAt) {
    proposal.sections = proposal.sections.filter(
      (section) =>
        !(section === "TEAM" && people.length === 0) &&
        !(section === "PAST_PROJECTS" && projects.length === 0) &&
        !(section === "INSURANCES" && documents.length === 0),
    );
  }

  // A renewed document is only listed if it is still ticked, so it can be swapped.
  const replaced = new Set(documents.map((d) => d.replacesId));
  const listed = documents.filter((d) => !replaced.has(d.id) || proposal.documentIds.includes(d.id));
  // Subcontractors can quote until the tender closes, so the price can still move.
  // Reading the clock is fine here: this renders per request.
  // eslint-disable-next-line react-hooks/purity
  const now = Date.now();
  // Subcontractors can quote until the tender closes, so the price can still move.
  const quotingOpen = isTenderOpen(own.tender, now);
  const facts: ProposalFacts = {
    today: new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Melbourne" }).format(now),
    hasPrice: totals.price !== undefined,
    priceWarnings: bidWarnings(totals),
    documents: documents.map((d) => ({ id: d.id, name: d.name, expiryDate: d.expiryDate, isOld: replaced.has(d.id) })),
    hasPeople: people.length > 0,
    hasProjects: projects.length > 0,
    missingFiles: files.filter((file) => !file.fileName).map((file) => file.title),
  };
  const saved: ProposalFormValues = {
    clientName: proposal.clientName,
    sections: proposal.sections,
    coverLetter: proposal.coverLetter,
    approach: proposal.approach,
    proposalDate: proposal.proposalDate ?? "",
    validityDays: proposal.validityDays,
    personIds: proposal.personIds,
    projectIds: proposal.projectIds,
    documentIds: proposal.documentIds,
  };

  return (
    <>
      <Link href={`/builder/tenders/${tenderId}?tab=bid`} className="text-sm text-muted hover:text-foreground">
        ← Back to tender
      </Link>
      <h1 className="mt-4 text-3xl font-bold">Your proposal</h1>
      <p className="mt-1 text-muted">
        {own.tender.project.name}. Nothing is sent from TenderFlow.
      </p>

      {/* One form and one Save: the database stores the fields and every tick together. */}
      <ActionForm resetKey={proposal.updatedAt} success="Proposal saved." action={saveProposal} className="group mt-6 flex flex-col gap-6">
        <input type="hidden" name="tenderId" value={tenderId} />
        <input type="hidden" name="updatedAt" value={proposal.updatedAt ?? ""} />

        <ProposalChecks saved={saved} facts={facts} />

        <FormTabs
          name={`proposal ${tenderId}`}
          tabs={[
            { id: "client", label: "Client and dates", content: (
              <>
              <section className={cardClass}>
                <h2 className="text-lg font-semibold">Client</h2>
                <p className="mt-1 text-muted">Who you are bidding to. Subcontractors never see this.</p>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <Field label="Client name" name="clientName" maxLength={200} defaultValue={proposal.clientName} />
                  <Field label="Contact person" name="clientContact" maxLength={200} defaultValue={proposal.clientContact} />
                </div>
                <div className="mt-3">
                  <Field label="Address" name="clientAddress" maxLength={500} defaultValue={proposal.clientAddress} />
                </div>
              </section>
              <section className={cardClass}>
                <h2 className="text-lg font-semibold">Dates</h2>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <Field label="Proposal date (empty = the day you create it)" name="proposalDate" type="date" defaultValue={proposal.proposalDate} />
                  <Field label="Price stays valid for (days)" name="validityDays" inputMode="numeric" required maxLength={3} defaultValue={proposal.validityDays} />
                </div>
              </section>
              </>
            ) },
            { id: "layout", label: "Layout", content: (
              <>
              <section className={cardClass}>
                <h2 className="text-lg font-semibold">Template</h2>
                <p className="mt-1 mb-3 text-muted">How your PDF looks. All three print the same information.</p>
                <TemplatePicker chosen={proposal.template} colour={branding.colour ?? DEFAULT_BRAND_COLOUR} />
              </section>
              <section className={cardClass}>
                <h2 className="text-lg font-semibold">Sections</h2>
                <p className="mt-1 mb-2 text-muted">These switches decide what is in your PDF. The arrows change the order. A cover page always comes first.</p>
                <SectionPicker included={proposal.sections} />
              </section>
              </>
            ) },
            { id: "content", label: "What to include", content: (
              <>
              <section className={cardClass}>
                <h2 className="text-lg font-semibold">Price</h2>
                <p className={`${offNote} group-has-[input[value=PRICE]:checked]:hidden`}>
                  Not in your PDF: “Price” is unticked under Sections.
                </p>
                <p className="mt-2">
                  {totals.price === undefined ? "Not priced yet" : `${formatCurrency(totals.price)} excluding GST`}
                  {" · "}
                  <Link href={`/builder/tenders/${tenderId}/bid`} className="underline">change it on your bid</Link>
                </p>
                {quotingOpen && (
                  <p className="mt-1 text-muted">
                    Quoting is open until {formatDateTime(own.tender.closesAt)}, so your price may still change.
                  </p>
                )}
                <label className="mt-3 flex items-start gap-2">
                  <input type="checkbox" name="showValues" defaultChecked={proposal.showSubcontractorValues} className="mt-1" />
                  <span>
                    Show each subcontractor&apos;s value
                    <span className="block text-muted">
                      {totals.price === undefined
                        ? "Your client will see what each subcontractor charged you."
                        : `Your client will see that ${formatCurrency(totals.quotesTotal)} of your ${formatCurrency(totals.price)} price (excluding GST) goes to subcontractors.`}
                    </span>
                  </span>
                </label>
              </section>
              <Ticks title="Your project team" empty="No key people yet." name="personId"
                off={<p className={`${offNote} group-has-[input[value=TEAM]:checked]:hidden`}>{people.length ? "Not in your PDF. Tick someone to include this section." : "Not in your PDF. Add key people on your Company page to include this section."}</p>} chosen={proposal.personIds}
                items={people.map((p) => ({ id: p.id, name: p.name, detail: p.position }))} />

              <Ticks title="Relevant experience" empty="No past projects yet." name="projectId"
                off={<p className={`${offNote} group-has-[input[value^=PAST]:checked]:hidden`}>{projects.length ? "Not in your PDF. Tick a project to include this section." : "Not in your PDF. Add past projects on your Company page to include this section."}</p>} chosen={proposal.projectIds}
                items={projects.map((p) => ({ id: p.id, name: p.name, detail: [p.location, p.yearCompleted].filter(Boolean).join(" · ") }))} />

              <Ticks title="Insurances and licences" empty="No company documents yet." name="documentId"
                off={<p className={`${offNote} group-has-[input[value=INSURANCES]:checked]:hidden`}>The summary table is not in your PDF. Ticked certificates are still attached at the end.</p>} chosen={proposal.documentIds}
                items={listed.map((d) => ({ id: d.id, name: d.name, detail: documentDetail(d, replaced.has(d.id)) }))} />
              <p className="text-sm text-muted">
                Add people, past projects and documents on your{" "}
                <Link href="/builder/company" className="underline">Company page</Link>. Save first, so you do not lose changes here.
              </p>
              </>
            ) },
            { id: "text", label: "Written text", content: (
              <>
              <section className={cardClass}>
                <h2 className="text-lg font-semibold">Written text</h2>
                <div className="mt-3 flex flex-col gap-3">
                  <div>
                    <Text label="Cover letter" name="coverLetter" rows={8} max={5000} value={proposal.coverLetter} />
                    <p className={`${offNote} group-has-[input[value^=COVER]:checked]:hidden`}>Not in your PDF: “Cover letter” is unticked under Sections.</p>
                  </div>
                  <div>
                    <Text label="Our approach" name="approach" rows={8} max={10000} value={proposal.approach} />
                    <p className={`${offNote} group-has-[input[value=APPROACH]:checked]:hidden`}>Not in your PDF: “Our approach” is unticked under Sections.</p>
                  </div>
                  <Text label="Your notes about this job (not in the proposal)" name="jobNotes" rows={3} max={5000} value={proposal.jobNotes} />
                </div>
              </section>
              </>
            ) },
            { id: "files", label: "Files", content: (
              <>
              <section className={cardClass}>
                <h2 className="text-lg font-semibold">Files for this proposal ({files.length})</h2>
                <p className="mt-1 text-muted">PDFs and pictures are added to the end of your PDF in the order shown; the arrows change it. Send Word and Excel files separately. These save straight away.</p>
                <ProposalFiles tenderId={tenderId} files={files} />
              </section>
              </>
            ) },
          ]}
        />

        {/* Stays at the bottom of the window, so Save is always at hand. */}
        <div className="sticky bottom-0 z-10 flex flex-col gap-2 border-t border-border bg-background py-3">
          <div className="flex flex-wrap items-center gap-3">
            <button type="submit" className={primaryClass}>Save proposal</button>
            <ProposalChecks saved={saved} facts={facts} compact />
          </div>
          <CreatePdfButton
            fileName={`${own.tender.project.name.replace(/[^\p{L}\p{N} -]/gu, "")} proposal.pdf`}
            content={proposalContent({
              companyName: company.name,
              profile,
              project: own.tender.project,
              proposal,
              totals,
              bid,
              tradePackages: own.tender.tradePackages,
              people,
              projects,
              documents,
              files,
              colour: branding.colour ?? DEFAULT_BRAND_COLOUR,
              logoUrl: branding.logo?.url,
            })}
          />
        </div>
      </ActionForm>
    </>
  );
}

function documentDetail(document: CompanyDocument, isOld: boolean) {
  return [
    companyDocumentLabels[document.type],
    document.expiryDate && `expires ${formatDate(document.expiryDate)}`,
    isOld && "an older version: a newer one is listed",
    !/\.(pdf|png|jpe?g)$/i.test(document.fileName) && "Word or Excel: a separate download",
  ].filter(Boolean).join(" · ");
}

function Ticks({ title, empty, name, items, chosen, off }: {
  title: string;
  off: ReactNode; // the note for when the section is unticked
  empty: string;
  name: string;
  items: { id: string; name: string; detail: ReactNode }[];
  chosen: string[];
}) {
  return (
    <section className={cardClass}>
      <h2 className="text-lg font-semibold">{title}</h2>
      {off}
      {items.length === 0 && <p className="mt-2 text-muted">{empty}</p>}
      <div className="mt-2 divide-y divide-border">
        {items.map((item) => (
          <label key={item.id} className="flex items-start gap-2 py-2">
            <input type="checkbox" name={name} value={item.id} defaultChecked={chosen.includes(item.id)} className="mt-1" />
            <span>
              <span className="font-medium">{item.name}</span>
              <span className="block text-muted">{item.detail}</span>
            </span>
          </label>
        ))}
      </div>
    </section>
  );
}

function Text({ label, name, rows, max, value }: { label: string; name: string; rows: number; max: number; value: string }) {
  return (
    <label className="block">
      <span className="mb-1 block text-muted">{label}</span>
      <textarea name={name} rows={rows} maxLength={max} defaultValue={value} className={fieldClass} />
    </label>
  );
}
