import { ContactDetails } from "@/components/ContactDetails";
import { DocumentList } from "@/components/DocumentList";
import { PackageActivityBadge } from "@/components/PackageActivityBadge";
import { PackageAddenda } from "@/components/PackageAddenda";
import { PackageResponseForm } from "@/components/PackageResponseForm";
import { PackageResult } from "@/components/PackageResult";
import { QuotePanel } from "@/components/QuotePanel";
import { summaryClass } from "@/components/styles";
import { addendaAfterQuote, addendaForPackage, type getAddenda } from "@/lib/addenda";
import type { getDocumentsForTender } from "@/lib/documents";
import { formatCurrency, formatDateTime, notQuotingReasonLabels, timeLeft, tradeLabels } from "@/lib/format";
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
  now: number;
};

// One trade package on the subcontractor's tender page: what it is, and what you can do.
export function TradePackageCard({
  pkg, tender, activity, quotes, result, addenda, documents, shownStatus, documentsChanged, now,
}: TradePackageCardProps) {
  const tracking = activity.trackingByPackageId.get(pkg.id);
  const sinceQuote = addendaAfterQuote(addenda, pkg.id, currentQuote(quotes));

  const canRespond = canRespondToPackage(tender, pkg);
  const current = currentQuote(quotes);
  const documentCount = (documents.byPackageId.get(pkg.id) ?? []).length;

  return (
    <li
      className="rounded-card border border-border bg-surface p-5"
    >
      {/* Name and due date on the left; your price on the right, once you have sent one. */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-semibold">{pkg.name}</h3>
            <span className="rounded-md bg-surface-muted px-2.5 py-1 text-xs font-medium">
              {tradeLabels[pkg.trade]}
            </span>
            <PackageActivityBadge
              invited={activity.invitedPackageIds.has(pkg.id)}
              status={tracking?.status}
            />
          </div>
          <p className="mt-1 text-sm text-muted">
            Quotes due {formatDateTime(pkg.quoteDueAt)} ·{" "}
            {canRespond
              ? `in ${timeLeft(pkg.quoteDueAt, now).toLowerCase()}`
              : shownStatus === "UPCOMING"
                ? "not taking responses yet"
                : "no longer taking responses"}
          </p>
        </div>
        {current && (
          <div className="sm:text-right">
            <p className="text-xl font-bold">
              {current.amount === undefined ? "Quoted" : formatCurrency(current.amount)}
            </p>
            <p className="text-sm text-muted">
              your current quote{current.amount === undefined ? "" : ", ex GST"}
            </p>
          </div>
        )}
      </div>
      {pkg.description && <p className="mt-3 text-sm">{pkg.description}</p>}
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
        // An offer still waiting for your answer is not settled.
        settled={Boolean(result) && result?.outcome !== "AWAITING_ACCEPTANCE"}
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
      <div className="mt-3 empty:hidden">
        <PackageResponseForm
          tradePackageId={pkg.id}
          invited={activity.invitedPackageIds.has(pkg.id)}
          status={tracking?.status}
          canRespond={canRespond}
          hasQuoteHistory={quotes.length > 0}
        />
      </div>
      <QuotePanel
        tradePackageId={pkg.id}
        trackingStatus={tracking?.status}
        quotes={quotes}
        // Once there is an outcome, the "check your quote" warning has nothing to add.
        sinceQuote={result ? [] : sinceQuote}
        canRespond={canRespond}
      />
      {/* Things to look up, folded away. <details> opens and closes without any JavaScript. */}
      {documentCount > 0 && (
        <details className="mt-3 border-t border-border pt-3">
          <summary className={summaryClass}>Documents ({documentCount})</summary>
          <div className="mt-2">
            <DocumentList documents={documents.byPackageId.get(pkg.id) ?? []} />
          </div>
        </details>
      )}
      {/* Only shown when it is someone other than the tender's contact. */}
      {pkg.contact && pkg.contact.id !== tender.contact?.id && (
        <details className="mt-3">
          <summary className={summaryClass}>Contact for this package</summary>
          <div className="mt-2">
            <ContactDetails contact={pkg.contact} />
          </div>
        </details>
      )}
    </li>
  );
}
