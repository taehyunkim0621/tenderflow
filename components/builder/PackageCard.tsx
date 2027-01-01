import { ActionForm } from "@/components/ActionForm";
import { PackageFields } from "@/components/builder/fields";
import { PackageCompanies } from "@/components/builder/PackageCompanies";
import { PackageDocuments } from "@/components/builder/PackageDocuments";
import { PackageQuotes } from "@/components/builder/PackageQuotes";
import { buttonClass, summaryClass } from "@/components/styles";
import type { getAddenda } from "@/lib/addenda";
import { deletePackage, editPublishedPackage, savePackage } from "@/lib/builder/actions";
import type { getSentInvitations } from "@/lib/directory/invitations";
import type { getPackageResponses } from "@/lib/directory/responses";
import type { getDocumentsForTender } from "@/lib/documents";
import { formatDateTime, toMelbourneInput, tradeLabels } from "@/lib/format";
import type { getReceivedQuotes } from "@/lib/quotes/received";
import type { getSelections } from "@/lib/selections";
import type { TenderWithDetails } from "@/lib/tenders";

// "Awaited<ReturnType<typeof getAddenda>>" means "whatever getAddenda gives back once it has
// finished". The type then follows the function, so it is written down only once.
type PackageCardProps = {
  pkg: TenderWithDetails["tradePackages"][number]; // one item of the tender's package list
  tender: TenderWithDetails;
  version: string | undefined; // sent back with an edit, so a stale one is refused
  isDraft: boolean;
  isLive: boolean; // published and not yet closed
  now: number;
  documents: Awaited<ReturnType<typeof getDocumentsForTender>>;
  addenda: Awaited<ReturnType<typeof getAddenda>>["issued"];
  // These four are already narrowed to this package.
  selection: Awaited<ReturnType<typeof getSelections>>[number] | undefined;
  quotes: Awaited<ReturnType<typeof getReceivedQuotes>>;
  responses: Awaited<ReturnType<typeof getPackageResponses>>;
  invitations: Awaited<ReturnType<typeof getSentInvitations>>;
};

// One trade package on the builder's tender page: its quotes, companies and editing.
export function PackageCard({
  pkg, tender, version, isDraft, isLive, now, documents, addenda, selection, quotes, responses, invitations,
}: PackageCardProps) {
  return (
    <li className="rounded-card border border-border bg-surface p-5">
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
      {!isDraft && <PackageQuotes addenda={addenda} selection={selection} canSelect={tender.status !== "CANCELLED"} quotes={quotes} />}
      {!isDraft && (
        <PackageCompanies
          tenderId={tender.id}
          packageId={pkg.id}
          responses={responses}
          cancelled={tender.status === "CANCELLED"}
          invitations={invitations}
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
          <ActionForm resetKey={version} success="Package saved." action={editPublishedPackage} className="mt-3 flex flex-col gap-3">
            <input type="hidden" name="updatedAt" value={version} />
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
            <ActionForm resetKey={version} success="Package saved." action={savePackage} className="mt-3 flex flex-col gap-3">
              <input type="hidden" name="updatedAt" value={version} />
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
  );
}
