import { declinePackage, setPackageInterest } from "@/lib/tracking/actions";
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
//   Interested           -> Remove interest
//   any later stage      -> nothing yet (Start quoting etc. come next)
export function PackageResponseForm({
  tradePackageId,
  invited,
  status,
  canRespond,
}: PackageResponseFormProps) {
  if (!canRespond) return null;
  if (status && status !== "INTERESTED") return null;

  if (status === "INTERESTED") {
    return (
      <form action={setPackageInterest}>
        <input type="hidden" name="tradePackageId" value={tradePackageId} />
        <input type="hidden" name="interested" value="false" />
        <button type="submit" className={buttonClass}>
          Remove interest
        </button>
      </form>
    );
  }

  // No response yet. Two separate forms, because each button runs a different action.
  return (
    <div className="flex flex-wrap items-center gap-3">
      <form action={setPackageInterest}>
        <input type="hidden" name="tradePackageId" value={tradePackageId} />
        <input type="hidden" name="interested" value="true" />
        <button type="submit" className={buttonClass}>
          {invited ? "Interested" : "Show interest"}
        </button>
      </form>

      {invited && (
        <form action={declinePackage} className="flex items-center gap-2">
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
        </form>
      )}
    </div>
  );
}
