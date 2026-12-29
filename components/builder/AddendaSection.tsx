import { ActionForm } from "@/components/ActionForm";
import { AddendumList } from "@/components/AddendumList";
import { UploadDocumentForm } from "@/components/builder/UploadDocumentForm";
import { FileLinks } from "@/components/DocumentList";
import { buttonClass, Field, fieldClass, primaryClass } from "@/components/builder/fields";
import { discardAddendum, issueAddendum, removeAddendumFile, saveAddendum } from "@/lib/builder/actions";
import type { AddendumFile } from "@/lib/documents";
import type { Addendum } from "@/types/addendum";
import type { TradePackage } from "@/types/trade-package";

const summaryClass = "cursor-pointer text-sm text-muted hover:text-foreground";

// Draft, issue and list addenda on a published tender. The database checks every rule again;
// this only decides what to show.
export function AddendaSection({ tenderId, issued, draft, packages, files, currentRevisionIds, pending, isLive, isAdmin, now }: {
  tenderId: string;
  issued: Addendum[];
  draft?: Addendum;
  packages: TradePackage[];
  files: Map<string, AddendumFile[]>; // of issued addenda
  pending: AddendumFile[]; // waiting in the draft
  currentRevisionIds: Set<string>;
  isLive: boolean; // open and not past its closing time
  isAdmin: boolean;
  now: number;
}) {
  const ids = (
    <>
      <input type="hidden" name="tenderId" value={tenderId} />
      {draft && <input type="hidden" name="addendumId" value={draft.id} />}
      {draft && <input type="hidden" name="updatedAt" value={draft.updatedAt} />}
    </>
  );

  const waiting = pending.length > 0 && (
    <ul className="mt-2 flex flex-col gap-2">
      {pending.map((file) => (
        <li key={file.revision.id} className="rounded-md bg-surface-muted px-3 py-2 text-sm">
          <div className="flex items-center justify-between gap-4">
            <span>
              <span className="font-medium">{file.title}</span>
              <span className="text-muted">
                {" "}· Revision {file.revision.label} · {file.packageIds.length === 0
                  ? "Whole tender"
                  : packages.filter((p) => file.packageIds.includes(p.id)).map((p) => p.name).join(", ")}
              </span>
            </span>
            <FileLinks revision={file.revision} />
          </div>
          <ActionForm action={removeAddendumFile} className="mt-2">
            <input type="hidden" name="tenderId" value={tenderId} />
            <input type="hidden" name="revisionId" value={file.revision.id} />
            <button type="submit" className={buttonClass}>Remove from draft</button>
          </ActionForm>
        </li>
      ))}
    </ul>
  );

  return (
    <section className="mt-6 rounded-card border border-border bg-surface p-6">
      <h2 className="text-lg font-semibold">Addenda ({issued.length})</h2>
      {issued.length > 0 && (
        <div className="mt-3">
          <AddendumList addenda={issued} packages={packages} files={files} currentRevisionIds={currentRevisionIds} />
        </div>
      )}

      {/* Folded until wanted; a draft in progress starts open. */}
      {isLive ? (
        <details open={Boolean(draft)} className="mt-4">
          <summary className={`inline-block cursor-pointer list-none font-semibold ${buttonClass}`}>
            {draft ? "Draft addendum" : "+ New addendum"}
          </summary>
          <p className="mt-1 text-sm text-muted">
            Only your company can see a draft. Subcontractors see it once it is issued.
          </p>
          {/* No success message without a draft, so "saved" does not linger after a discard. */}
          <ActionForm
            resetKey={draft?.updatedAt ?? `new-${issued.length}`}
            success={draft ? "Draft saved." : undefined}
            action={saveAddendum}
            className="mt-3 flex flex-col gap-3"
          >
            {ids}
            <Field label="Title" name="title" required maxLength={200} defaultValue={draft?.title} />
            <label className="block">
              <span className="mb-1 block text-sm text-muted">What changed</span>
              <textarea name="description" rows={4} required maxLength={5000} defaultValue={draft?.description} className={fieldClass} />
            </label>
            <fieldset>
              <legend className="mb-1 text-sm text-muted">
                Affected packages (tick none for the whole tender)
              </legend>
              {packages.map((pkg) => {
                const closed = Date.parse(pkg.quoteDueAt) <= now;
                const ticked = draft?.packageIds.includes(pkg.id) ?? false;
                return (
                  <label key={pkg.id} className="flex items-center gap-2 text-sm">
                    {/* A closed package stays clickable if ticked, so it can be unticked. */}
                    <input type="checkbox" name="packageId" value={pkg.id} defaultChecked={ticked} disabled={closed && !ticked} />
                    {pkg.name}
                    {closed && <span className="text-muted">(quotes closed)</span>}
                  </label>
                );
              })}
            </fieldset>
            <div><button type="submit" className={buttonClass}>Save draft</button></div>
          </ActionForm>

          {draft ? (
            <div className="mt-4">
              <h4 className="text-sm font-semibold">Files in this draft ({pending.length})</h4>
              {waiting}
              <details className="mt-2">
                <summary className={summaryClass}>Add a new document</summary>
                <UploadDocumentForm tenderId={tenderId} packages={packages} />
              </details>
              <p className="mt-2 text-sm text-muted">
                For a new revision of an existing file, use that document under Documents above.
              </p>
            </div>
          ) : (
            <p className="mt-2 text-sm text-muted">Save the draft first to attach files.</p>
          )}

          {draft &&
            (isAdmin ? (
              <details className="mt-3">
                <summary className={summaryClass}>Issue this addendum</summary>
                <p className="mt-2 text-sm text-muted">
                  This issues the last saved draft, so save any changes first. An issued addendum
                  cannot be changed or deleted.
                </p>
                <ActionForm action={issueAddendum} className="mt-2">
                  {ids}
                  <button type="submit" className={primaryClass}>Confirm issue</button>
                </ActionForm>
              </details>
            ) : (
              <p className="mt-3 text-sm text-muted">An admin in your company can issue it.</p>
            ))}
        </details>
      ) : (
        <p className="mt-2 text-sm text-muted">
          Addenda cannot be issued on a closed or cancelled tender.
          {draft && ` The unissued draft "${draft.title}" can be discarded.`}
        </p>
      )}
      {!isLive && waiting}

      {draft && (
        <details className="mt-3">
          <summary className={summaryClass}>Discard draft</summary>
          <ActionForm action={discardAddendum} className="mt-2">
            {ids}
            <button type="submit" className={buttonClass}>Confirm discard</button>
          </ActionForm>
        </details>
      )}
    </section>
  );
}
