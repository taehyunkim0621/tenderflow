import { ActionForm } from "@/components/ActionForm";
import {
  advancePackage,
  declinePackage,
  reconsiderNotQuoting,
  setPackageInterest,
  stopQuoting,
} from "@/lib/tracking/actions";
import { FORWARD_STEPS } from "@/lib/tracking/steps";
import { notQuotingReasonLabels } from "@/lib/format";
import type { ActionState } from "@/types/action-state";
import { NOT_QUOTING_REASONS, type PackageTrackingStatus } from "@/types/package-tracking";
import { buttonClass, primaryClass } from "@/components/styles";

type PackageResponseFormProps = {
  tradePackageId: string;
  invited: boolean;
  status?: PackageTrackingStatus; // missing = no response yet ("not reviewed")
  canRespond: boolean; // tender open AND package not past its quote due time
  hasQuoteHistory: boolean; // any quote at all (draft, submitted or withdrawn) for this package
};

type Action = (previousState: ActionState, formData: FormData) => Promise<ActionState>;

// One button that runs one action for this package. Extra hidden values (like "to")
// go in `fields`.
function ActionButton({
  action,
  tradePackageId,
  label,
  fields = {},
  primary = false,
}: {
  action: Action;
  tradePackageId: string;
  label: string;
  fields?: Record<string, string>;
  primary?: boolean; // the step that moves things forward
}) {
  return (
    <ActionForm action={action}>
      <input type="hidden" name="tradePackageId" value={tradePackageId} />
      {Object.entries(fields).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <button type="submit" className={primary ? primaryClass : buttonClass}>
        {label}
      </button>
    </ActionForm>
  );
}

// "Not quoting" with an optional reason.
function DeclineForm({ tradePackageId }: { tradePackageId: string }) {
  return (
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
  );
}

// What can the organisation do with this package right now?
//
//   no response   -> Interested (and, if invited, Not quoting + reason)
//   Interested    -> Start quoting | Not quoting | Remove interest (only if no quote history)
//   Quoting       -> Stop quoting   (the quote form itself is QuotePanel)
//   Quoted        -> nothing here: withdraw quotes in QuotePanel
//   Not quoting   -> Change my mind
//
// Every button stops at the due date: canRespond is false after that.
export function PackageResponseForm({
  tradePackageId,
  invited,
  status,
  canRespond,
  hasQuoteHistory,
}: PackageResponseFormProps) {
  if (!canRespond || status === "QUOTED") return null;

  const row = "flex flex-wrap items-center gap-3";

  if (status === "NOT_QUOTING") {
    return (
      <div className={row}>
        <ActionButton action={reconsiderNotQuoting} tradePackageId={tradePackageId} label="Change my mind" />
      </div>
    );
  }

  if (status === "QUOTING") {
    return (
      <div className={row}>
        <ActionButton action={stopQuoting} tradePackageId={tradePackageId} label="Stop quoting" />
      </div>
    );
  }

  if (status === "INTERESTED") {
    const step = FORWARD_STEPS[status];
    return (
      <div className={row}>
        <ActionButton
          action={advancePackage}
          tradePackageId={tradePackageId}
          label={step.label}
          primary
          fields={{ to: step.to }}
        />
        {/* Removing the row is refused while any quote exists (the database keeps quote
            history), so then "Not quoting" is the way out. */}
        {!hasQuoteHistory && (
          <ActionButton
            action={setPackageInterest}
            tradePackageId={tradePackageId}
            label="Remove interest"
            fields={{ interested: "false" }}
          />
        )}
        <DeclineForm tradePackageId={tradePackageId} />
      </div>
    );
  }

  // No response yet.
  return (
    <div className={row}>
      <ActionButton
        action={setPackageInterest}
        tradePackageId={tradePackageId}
        label={invited ? "Interested" : "Show interest"}
        primary
        fields={{ interested: "true" }}
      />
      {invited && <DeclineForm tradePackageId={tradePackageId} />}
    </div>
  );
}
