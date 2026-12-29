import { ActionForm } from "@/components/ActionForm";
import { buttonClass, primaryClass } from "@/components/builder/fields";
import { notifyUnsuccessful, setTenderResult } from "@/lib/builder/actions";
import type { TenderResult } from "@/lib/awards";
import { formatDateTime } from "@/lib/format";

type Outcome = TenderResult["result"];

// The database stores WON and LOST. People read these words.
const outcomeLabels: Record<Outcome, string> = { WON: "Successful", LOST: "Unsuccessful" };

// The tender's outcome. "told" = a company has heard something, so the database will refuse
// a change.
export function ResultForms({ tenderId, result, told, isAdmin, quoters }: {
  tenderId: string;
  result?: TenderResult;
  told: boolean;
  isAdmin: boolean;
  quoters: number; // companies with a current quote
}) {
  // What the page is showing, sent along so a colleague's change is not overwritten.
  const hidden = (
    <>
      <input type="hidden" name="tenderId" value={tenderId} />
      <input type="hidden" name="seen" value={result?.result ?? ""} />
    </>
  );

  // One question, one save button. Radio buttons with the same "name" allow one choice.
  const question = (
    <ActionForm resetKey={result?.result ?? ""} action={setTenderResult} className="mt-3 flex flex-col gap-2">
      {hidden}
      {(["WON", "LOST"] as const).map((outcome) => (
        <label key={outcome} className="flex items-center gap-2">
          <input type="radio" name="result" value={outcome} required defaultChecked={result?.result === outcome} />
          <span className="font-medium">{outcomeLabels[outcome]}</span>
          {outcome === "WON" && <span className="text-muted">You can then award packages</span>}
        </label>
      ))}
      <div className="mt-1">
        <button type="submit" className={primaryClass}>Save outcome</button>
      </div>
    </ActionForm>
  );
  const note = (
    <p className="mt-3 text-muted">
      Only your company sees this. While it is recorded, the tender cannot be reopened or cancelled.
    </p>
  );

  return (
    <section className="mt-6 rounded-card border border-border bg-surface p-6 text-sm">
      <h2 className="text-lg font-semibold">Tender outcome</h2>
      {result && (
        <p className="mt-1">
          <span className="font-semibold">{outcomeLabels[result.result]}</span>
          <span className="text-muted"> · recorded {formatDateTime(result.recordedAt)}</span>
        </p>
      )}
      {result?.notifiedAt && (
        <p className="mt-2 text-muted">Subcontractors notified on {formatDateTime(result.notifiedAt)}.</p>
      )}
      {isAdmin && result?.result === "LOST" && !result.notifiedAt && quoters > 0 && (
        <details className="mt-3">
          <summary className={`inline-block cursor-pointer ${primaryClass}`}>Notify subcontractors</summary>
          <p className="mt-2 max-w-md text-muted">
            {quoters === 1 ? "1 company that quoted" : `${quoters} companies that quoted`} will be
            notified that your tender was unsuccessful. This can only be done once, and the outcome
            can&apos;t be changed afterwards.
          </p>
          <ActionForm action={notifyUnsuccessful} className="mt-2">
            <input type="hidden" name="tenderId" value={tenderId} />
            <button type="submit" className={buttonClass}>Send notification</button>
          </ActionForm>
        </details>
      )}
      {!isAdmin ? (
        <p className="mt-2 text-muted">
          {!result && "Not recorded yet. "}An admin in your company records the outcome and awards packages.
        </p>
      ) : told ? (
        <p className="mt-2 text-muted">The outcome is now fixed, because a company has been told something.</p>
      ) : !result ? (
        <>
          <p className="mt-2">How did your tender go?</p>
          {question}
          {note}
        </>
      ) : (
        <details className="mt-2">
          <summary className="cursor-pointer text-muted hover:text-foreground">Change</summary>
          {question}
          <ActionForm action={setTenderResult} className="mt-3">
            {hidden}
            <input type="hidden" name="result" value="" />
            <button type="submit" className={buttonClass}>Remove outcome</button>
          </ActionForm>
          {note}
        </details>
      )}
    </section>
  );
}
