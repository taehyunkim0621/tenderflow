import { ContactDetails } from "@/components/ContactDetails";
import { DocumentList } from "@/components/DocumentList";
import { PackageActivityBadge } from "@/components/PackageActivityBadge";
import { PackageAddenda } from "@/components/PackageAddenda";
import { PackageResponseForm } from "@/components/PackageResponseForm";
import { PackageResult } from "@/components/PackageResult";
import { QuotePanel } from "@/components/QuotePanel";
import { addendaAfterQuote, addendaForPackage, type getAddenda } from "@/lib/addenda";
import type { getDocumentsForTender } from "@/lib/documents";
import { formatDateTime, notQuotingReasonLabels, tradeLabels } from "@/lib/format";
import { currentQuote } from "@/lib/quotes/current";
import type { getQuotesByPackage } from "@/lib/quotes/queries";
import type { getMyResults } from "@/lib/results";
import type { SubcontractorActivity } from "@/lib/subcontractor-activity";
import { canRespondToPackage, type shownTenderStatus, type TenderWithDetails } from "@/lib/tenders";

// "Awaited<ReturnType<typeof getAddenda>>" means "whatever getAddenda gives back once it has
// finished". The type then follows the function, so it is written down only once.
type TradePackageCardProps = {
  pkg: TenderWithDetails["tradePackages"][number]; // one item of the tender's package list
  tender: TenderWithDetails;
  activity: SubcontractorActivity;
  quotes: NonNullable<ReturnType<Awaited<ReturnType<typeof getQuotesByPackage>>["get"]>>;
  result: ReturnType<Awaited<ReturnType<typeof getMyResults>>["get"]>;
  addenda: Awaited<ReturnType<typeof getAddenda>>["issued"];
  documents: Awaited<ReturnType<typeof getDocumentsForTender>>;
  shownStatus: ReturnType<typeof shownTenderStatus>;
  documentsChanged: boolean; // changed by something other than an addendum
};

// One trade package on the subcontractor's tender page: what it is, and what you can do.
export function TradePackageCard({
  pkg, tender, activity, quotes, result, addenda, documents, shownStatus, documentsChanged,
}: TradePackageCardProps) {
  const tracking = activity.trackingByPackageId.get(pkg.id);
  const sinceQuote = addendaAfterQuote(addenda, pkg.id, currentQuote(quotes));

  return (
    <li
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
          builder={tender.headContractor.name}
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
      {documentsChanged && (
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
          hasQuoteHistory={quotes.length > 0}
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
}
