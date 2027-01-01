import { ActionForm } from "@/components/ActionForm";
import { Field } from "@/components/builder/fields";
import { cancelTender, closeTender, extendTender } from "@/lib/builder/actions";
import { toMelbourneInput } from "@/lib/format";
import type { TenderWithDetails } from "@/lib/tenders";
import { buttonClass, primaryClass, summaryClass } from "@/components/styles";

// Close early, extend (or reopen) and cancel. Shown to admins for a published tender; the
// database checks the same rules again. A server component: the forms inside it are the
// only parts that run in the browser.
export function LifecycleSection({ tender, versions, isLive }: {
  tender: TenderWithDetails;
  versions: { tender: string; packages: Map<string, string> };
  isLive: boolean; // open and not past its closing time
}) {
  const hidden = (
    <>
      <input type="hidden" name="tenderId" value={tender.id} />
      <input type="hidden" name="updatedAt" value={versions.tender} />
    </>
  );

  return (
    // Rarely needed, and hard to undo, so it stays folded until asked for.
    <details className="mt-6 rounded-card border border-border bg-surface p-6 text-sm">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-4">
        <span className="text-muted">
          {isLive ? "Close early, extend or cancel this tender" : "Reopen or cancel this tender"}
        </span>
        <span className="rounded-md border border-border px-3 py-1 font-medium">Manage ▾</span>
      </summary>
      <div className="mt-4 flex flex-col gap-3">
        <details>
          <summary className={summaryClass}>{isLive ? "Extend the times" : "Reopen with new times"}</summary>
          <p className="mt-2 text-sm text-muted">
            Times can only move later. A package left with a past due time stays closed.
          </p>
          <ActionForm resetKey={versions.tender} success="Closing time extended." action={extendTender} className="mt-3 flex flex-col gap-3">
            <input type="hidden" name="tenderId" value={tender.id} />
            <input type="hidden" name="tenderVersion" value={versions.tender} />
            {[...versions.packages].map(([id, version]) => (
              <input key={id} type="hidden" name="packageVersion" value={version} />
            ))}
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Tender closes (Melbourne time)" name="closes" type="datetime-local" required defaultValue={toMelbourneInput(tender.closesAt)} />
              {tender.tradePackages.map((pkg) => (
                <Field
                  key={pkg.id}
                  label={`${pkg.name}: quotes due`}
                  name={`due-${pkg.id}`}
                  type="datetime-local"
                  required
                  defaultValue={toMelbourneInput(pkg.quoteDueAt)}
                />
              ))}
            </div>
            <div><button type="submit" className={primaryClass}>{isLive ? "Save new times" : "Reopen tender"}</button></div>
          </ActionForm>
        </details>

        {isLive && (
          <details>
            <summary className={summaryClass}>Close now</summary>
            <p className="mt-2 text-sm text-muted">
              Subcontractors can no longer respond. Quotes are kept, and you can reopen it later.
            </p>
            <ActionForm action={closeTender} className="mt-2">
              {hidden}
              <button type="submit" className={buttonClass}>Confirm close</button>
            </ActionForm>
          </details>
        )}

        <details>
          <summary className={summaryClass}>Cancel tender</summary>
          <p className="mt-2 text-sm text-muted">
            This tender will not go ahead. It cannot be undone, and you cannot start another
            tender for this project.
          </p>
          <ActionForm action={cancelTender} className="mt-2">
            {hidden}
            <button type="submit" className={buttonClass}>Confirm cancel</button>
          </ActionForm>
        </details>
      </div>
    </details>
  );
}
