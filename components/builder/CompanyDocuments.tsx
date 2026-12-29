import { ActionForm } from "@/components/ActionForm";
import { AddCompanyDocument } from "@/components/builder/AddCompanyDocument";
import { CompanyDocumentFields } from "@/components/builder/CompanyDocumentFields";
import { CompanyUploadForm } from "@/components/builder/CompanyUploadForm";
import { buttonClass } from "@/components/builder/fields";
import { deleteCompanyDocument, editCompanyDocument } from "@/lib/builder/company-document-actions";
import { COMPANY_DOCUMENT_TYPES, companyDocumentLabels, expiryStatus } from "@/lib/company-document-types";
import type { CompanyDocument } from "@/lib/company-documents";
import { formatCurrency, formatDate } from "@/lib/format";

const badges = {
  current: ["Current", "bg-status-quoted-bg text-status-quoted-fg"],
  expiring: ["Expiring soon", "bg-status-quoting-bg text-status-quoting-fg"],
  expired: ["Expired", "bg-status-closing-bg text-status-closing-fg"],
} as const;

const summaryClass = "cursor-pointer text-muted hover:text-foreground";

// Adding is at the top. Each document is one folded row, the ones needing attention first.
// "Older versions" are those a newer one replaced.
export function CompanyDocuments({ documents, now }: { documents: CompanyDocument[]; now: Date }) {
  const replaced = new Set(documents.map((d) => d.replacesId));
  const order = { expired: 0, expiring: 1, current: 2 };
  const latest = documents
    .filter((d) => !replaced.has(d.id))
    .sort((a, b) =>
      order[expiryStatus(a.expiryDate, now)] - order[expiryStatus(b.expiryDate, now)] ||
      COMPANY_DOCUMENT_TYPES.indexOf(a.type) - COMPANY_DOCUMENT_TYPES.indexOf(b.type));
  const missing = COMPANY_DOCUMENT_TYPES.filter(
    (type) => type !== "OTHER" && !latest.some((d) => d.type === type),
  );

  return (
    <>
      <AddCompanyDocument missing={missing} />
      <div className="mt-4 flex flex-col gap-2">
        {latest.map((document) => (
          <Document key={document.id} document={document} documents={documents} now={now} />
        ))}
      </div>
    </>
  );
}

function Document({ document, documents, now }: {
  document: CompanyDocument;
  documents: CompanyDocument[];
  now: Date;
}) {
  const older: CompanyDocument[] = [];
  let previous = documents.find((d) => d.id === document.replacesId);
  while (previous) {
    older.push(previous);
    const id = previous.replacesId;
    previous = documents.find((d) => d.id === id);
  }
  const [label, colours] = badges[expiryStatus(document.expiryDate, now)];

  return (
    // "group" lets the arrow inside react to this row being open.
    <details className="group rounded-md border border-border">
      <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 p-3 hover:bg-surface-muted">
        <span aria-hidden className="text-muted group-open:rotate-90">▸</span>
        <span className="min-w-0 grow">
          <span className="font-medium">{document.name}</span>
          <span className="block text-muted">{expiry(document)}</span>
        </span>
        <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${colours}`}>{label}</span>
      </summary>
      <div className="border-t border-border p-3">
      <Details document={document} />
      <details className="mt-2">
        <summary className={summaryClass}>Renew</summary>
        <p className="mt-1 text-muted">Upload the new certificate. This one is kept as an older version.</p>
        <CompanyUploadForm type={document.type} renews={document} />
      </details>
      <details className="mt-1">
        <summary className={summaryClass}>Correct details or remove</summary>
        <ActionForm resetKey={document.updatedAt} success="Saved." action={editCompanyDocument} className="mt-2 flex flex-col gap-3">
          <input type="hidden" name="documentId" value={document.id} />
          <input type="hidden" name="updatedAt" value={document.updatedAt} />
          <CompanyDocumentFields type={document.type} values={document} />
          <div><button type="submit" className={buttonClass}>Save details</button></div>
        </ActionForm>
        <ActionForm action={deleteCompanyDocument} className="mt-2">
          <input type="hidden" name="documentId" value={document.id} />
          <button type="submit" className="text-xs underline">Added by mistake? Remove it and its file</button>
        </ActionForm>
      </details>
      {older.length > 0 && (
        <details className="mt-1">
          <summary className={summaryClass}>Older versions ({older.length})</summary>
          {older.map((old) => (
            <div key={old.id} className="mt-2 border-l-2 border-border pl-3">
              <Details document={old} />
            </div>
          ))}
        </details>
      )}
      </div>
    </details>
  );
}

// Midday, so the date cannot slip a day in another time zone.
function expiry({ expiryDate }: CompanyDocument) {
  return expiryDate ? `Expires ${formatDate(`${expiryDate}T12:00:00Z`)}` : "No expiry date";
}

function Details({ document }: { document: CompanyDocument }) {
  const facts = [
    document.referenceNumber && `No. ${document.referenceNumber}`,
    document.insurer,
    document.nameInsured && `Insured: ${document.nameInsured}`,
    document.sumInsured !== undefined && `Sum insured ${formatCurrency(document.sumInsured)}`,
    companyDocumentLabels[document.type],
    expiry(document),
  ].filter(Boolean);
  return (
    <>
      <p className="text-muted">{facts.join(" · ")}</p>
      {document.url && (
        <a href={document.url} className="break-all underline" target="_blank" rel="noreferrer">
          {document.fileName}
        </a>
      )}
    </>
  );
}
