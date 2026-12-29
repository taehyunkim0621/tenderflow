import { Suspense, type ReactNode } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/ActionForm";
import { Field, fieldClass, primaryClass } from "@/components/builder/fields";
import { ProposalFiles } from "@/components/builder/ProposalFiles";
import { SectionPicker } from "@/components/builder/SectionPicker";
import { SiteHeader } from "@/components/SiteHeader";
import { getAddenda } from "@/lib/addenda";
import { bidWarnings, calculateBid } from "@/lib/bid-totals";
import { getBid } from "@/lib/bids";
import { saveProposal } from "@/lib/builder/actions";
import { getOwnTender } from "@/lib/builder/queries";
import { getCompanyDetails } from "@/lib/company";
import { companyDocumentLabels } from "@/lib/company-document-types";
import { getCompanyDocuments, type CompanyDocument } from "@/lib/company-documents";
import { getCurrentHeadContractor } from "@/lib/current-organisation";
import { formatCurrency, formatDate, formatDateTime } from "@/lib/format";
import { getProposal, getProposalFiles, type Proposal, type ProposalFile } from "@/lib/proposals";
import { getReceivedQuotes } from "@/lib/quotes/received";
import { getSelections } from "@/lib/selections";
import { isTenderOpen } from "@/lib/tenders";

export const metadata = {
  title: "Your proposal | TenderFlow",
};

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

  const [proposal, { people, projects }, documents, quotes, selections, addenda, bid, files] = await Promise.all([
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

  // A renewed document is only listed if it is still ticked, so it can be swapped.
  const replaced = new Set(documents.map((d) => d.replacesId));
  const listed = documents.filter((d) => !replaced.has(d.id) || proposal.documentIds.includes(d.id));
  // Subcontractors can quote until the tender closes, so the price can still move.
  // Reading the clock is fine here: this renders per request.
  // eslint-disable-next-line react-hooks/purity
  const quotingOpen = isTenderOpen(own.tender, Date.now());
  const priceWarnings = [
    ...(quotingOpen
      ? [`Quoting is open until ${formatDateTime(own.tender.closesAt)}, so prices may change`]
      : []),
    ...bidWarnings(totals),
  ];
  const warnings = proposalWarnings(proposal, priceWarnings, totals.price, documents, replaced, files);

  return (
    <>
      <Link href={`/builder/tenders/${tenderId}`} className="text-sm text-muted hover:text-foreground">
        ← Back to tender
      </Link>
      <h1 className="mt-4 text-3xl font-bold">Your proposal</h1>
      <p className="mt-1 text-muted">
        {own.tender.project.name}. Nothing is sent from TenderFlow. Creating the PDF comes later.
      </p>

      {warnings.length > 0 && (
        <section className="mt-6 rounded-card border border-border bg-status-closing-bg p-4 text-sm text-status-closing-fg">
          <h2 className="font-semibold">Check before you send it</h2>
          <ul className="mt-1 list-disc pl-5">
            {warnings.map((warning) => <li key={warning}>{warning}</li>)}
          </ul>
        </section>
      )}

      {/* One form and one Save: the database stores the fields and every tick together. */}
      <ActionForm resetKey={proposal.updatedAt} success="Proposal saved." action={saveProposal} className="mt-6 flex flex-col gap-6">
        <input type="hidden" name="tenderId" value={tenderId} />
        <input type="hidden" name="updatedAt" value={proposal.updatedAt ?? ""} />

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
          <h2 className="text-lg font-semibold">Sections</h2>
          <p className="mt-1 mb-2 text-muted">Tick what to include. The arrows change the order. A cover page always comes first.</p>
          <SectionPicker included={proposal.sections} />
        </section>

        <section className={cardClass}>
          <h2 className="text-lg font-semibold">Price</h2>
          <p className="mt-2">
            {totals.price === undefined ? "Not priced yet" : `${formatCurrency(totals.price)} excluding GST`}
            {" · "}
            <Link href={`/builder/tenders/${tenderId}/bid`} className="underline">change it on your bid</Link>
          </p>
          <label className="mt-3 flex items-start gap-2">
            <input type="checkbox" name="showValues" defaultChecked={proposal.showSubcontractorValues} className="mt-1" />
            <span>
              Show each subcontractor&apos;s value
              <span className="block text-muted">The client can then work out your margin.</span>
            </span>
          </label>
        </section>

        <Ticks title="Project team" empty="No key people yet." name="personId" chosen={proposal.personIds}
          items={people.map((p) => ({ id: p.id, name: p.name, detail: p.position }))} />

        <Ticks title="Past projects" empty="No past projects yet." name="projectId" chosen={proposal.projectIds}
          items={projects.map((p) => ({ id: p.id, name: p.name, detail: [p.location, p.yearCompleted].filter(Boolean).join(" · ") }))} />

        <Ticks title="Certificates and documents" empty="No company documents yet." name="documentId" chosen={proposal.documentIds}
          items={listed.map((d) => ({ id: d.id, name: d.name, detail: documentDetail(d, replaced.has(d.id)) }))} />

        <section className={cardClass}>
          <h2 className="text-lg font-semibold">Files for this proposal ({files.length})</h2>
          <p className="mt-1 text-muted">These save as soon as you add them.</p>
          <ProposalFiles tenderId={tenderId} files={files} />
        </section>

        <section className={cardClass}>
          <h2 className="text-lg font-semibold">Written text</h2>
          <div className="mt-3 flex flex-col gap-3">
            <Text label="Cover letter" name="coverLetter" rows={8} max={5000} value={proposal.coverLetter} />
            <Text label="Our approach" name="approach" rows={8} max={10000} value={proposal.approach} />
            <Text label="Your notes about this job (not in the proposal)" name="jobNotes" rows={3} max={5000} value={proposal.jobNotes} />
          </div>
        </section>

        <section className={cardClass}>
          <h2 className="text-lg font-semibold">Dates</h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <Field label="Proposal date (empty = the day you create it)" name="proposalDate" type="date" defaultValue={proposal.proposalDate} />
            <Field label="Price stays valid for (days)" name="validityDays" inputMode="numeric" required maxLength={3} defaultValue={proposal.validityDays} />
          </div>
        </section>

        <p className="text-sm text-muted">
          Add people, past projects and documents on your{" "}
          <Link href="/builder/company" className="underline">Company page</Link>. Save first, so you do not lose changes here.
        </p>
        <div><button type="submit" className={primaryClass}>Save proposal</button></div>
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

// Worked out from what is SAVED, so it updates after each save.
function proposalWarnings(
  proposal: Proposal,
  priceWarnings: string[],
  price: number | undefined,
  documents: CompanyDocument[],
  replaced: Set<string | undefined>,
  files: ProposalFile[],
) {
  const melbourne = new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Melbourne" });
  const start = proposal.proposalDate ?? melbourne.format(new Date());
  // The last day the price is valid, as "YYYY-MM-DD".
  const end = new Date(`${start}T00:00:00Z`);
  end.setUTCDate(end.getUTCDate() + proposal.validityDays);
  const validUntil = end.toISOString().slice(0, 10);

  const chosen = documents.filter((d) => proposal.documentIds.includes(d.id));
  const has = (section: Proposal["sections"][number]) => proposal.sections.includes(section);
  return [
    !proposal.clientName && "No client name",
    price === undefined && "No margin set, so there is no price",
    ...priceWarnings,
    ...chosen
      .filter((d) => d.expiryDate && d.expiryDate < validUntil)
      .map((d) => `${d.name} expires ${formatDate(d.expiryDate!)}, before your price does (${formatDate(validUntil)})`),
    ...chosen.filter((d) => replaced.has(d.id)).map((d) => `${d.name} has been renewed. Tick the newer one`),
    has("COVER_LETTER") && !proposal.coverLetter && "The cover letter is empty",
    has("APPROACH") && !proposal.approach && "Our approach is empty",
    has("TEAM") && proposal.personIds.length === 0 && "No one is ticked for the project team",
    has("PAST_PROJECTS") && proposal.projectIds.length === 0 && "No past projects are ticked",
    has("INSURANCES") && proposal.documentIds.length === 0 && "No certificates are ticked",
    ...files.filter((file) => !file.fileName).map((file) => `${file.title} has no file`),
  ].filter((warning): warning is string => Boolean(warning));
}

function Ticks({ title, empty, name, items, chosen }: {
  title: string;
  empty: string;
  name: string;
  items: { id: string; name: string; detail: ReactNode }[];
  chosen: string[];
}) {
  return (
    <section className={cardClass}>
      <h2 className="text-lg font-semibold">{title}</h2>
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
