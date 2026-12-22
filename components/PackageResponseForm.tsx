import { ActionForm } from "@/components/ActionForm";
import { advancePackage, declinePackage, setPackageInterest } from "@/lib/tracking/actions";
import { FORWARD_STEPS } from "@/lib/tracking/steps";
import { notQuotingReasonLabels } from "@/lib/format";
import { NOT_QUOTING_REASONS, type PackageTrackingStatus } from "@/types/package-tracking";

type PackageResponseFormProps = {
  tradePackageId: string;
  invited: boolean;
  status?: PackageTrackingStatus; // missing = no response yet ("not reviewed")
  canRespond: boolean; // tender open AND package not past its quote due time
};

const buttonClass =
  "rounded-md border border-border bg-surface px-3 py-1.5 text-sm font-medium hover:bg-surface-muted";

// What can the organisation do with this package right now?
//   no response yet      -> Interested (and, if invited, Not quoting + reason)
//   Interested           -> Start quoting (and Remove interest)
//   Quoting / Quoted     -> nothing here: quotes are handled by QuotePanel
//   Not quoting          -> nothing yet
export function PackageResponseForm({
  tradePackageId,
  invited,
  status,
  canRespond,
}: PackageResponseFormProps) {
  if (!canRespond) return null;
  // From Quoting onwards the quote form takes over; Not quoting is final for now.
  if (status === "QUOTING" || status === "QUOTED" || status === "NOT_QUOTING") return null;

  if (status) {
    // INTERESTED: offer the one forward step from FORWARD_STEPS.
    const step = FORWARD_STEPS[status];
    return (
      <div className="flex flex-wrap items-center gap-3">
        <ActionForm action={advancePackage}>
          <input type="hidden" name="tradePackageId" value={tradePackageId} />
          <input type="hidden" name="to" value={step.to} />
          <button type="submit" className={buttonClass}>
            {step.label}
          </button>
        </ActionForm>

        {/* Taking interest back is only possible before quoting starts. */}
        <ActionForm action={setPackageInterest}>
          <input type="hidden" name="tradePackageId" value={tradePackageId} />
          <input type="hidden" name="interested" value="false" />
          <button type="submit" className={buttonClass}>
            Remove interest
          </button>
        </ActionForm>
      </div>
    );
  }

  // No response yet. Two separate forms, because each button runs a different action.
  return (
    <div className="flex flex-wrap items-center gap-3">
      <ActionForm action={setPackageInterest}>
        <input type="hidden" name="tradePackageId" value={tradePackageId} />
        <input type="hidden" name="interested" value="true" />
        <button type="submit" className={buttonClass}>
          {invited ? "Interested" : "Show interest"}
        </button>
      </ActionForm>

      {invited && (
        <ActionForm action={declinePackage} className="flex items-center gap-2">
          <input type="hidden" name="tradePackageId" value={tradePackageId} />
          <select
            name="reason"
            defaultValue=""
            aria-label="Reason for not quoting (optional)"
            className="rounded-md border border-border bg-surface px-2 py-1.5 text-sm"
          >
            <option value="">Reason (optional)</option>
            {NOT_QUOTING_REASONS.map((reason) => (
              <option key={reason} value={reason}>
                {notQuotingReasonLabels[reason]}
              </option>
            ))}
          </select>
          <button type="submit" className={buttonClass}>
            Not quoting
          </button>
        </ActionForm>
      )}
    </div>
  );
}
