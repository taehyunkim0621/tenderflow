import { ActionForm } from "@/components/ActionForm";
import { DocumentFields, PackageChecks } from "@/components/builder/DocumentFields";
import { buttonClass, fieldClass } from "@/components/builder/fields";
import { UploadDocumentForm } from "@/components/builder/UploadDocumentForm";
import { deleteDocument, editDocument, withdrawDocument } from "@/lib/builder/document-actions";
import type { DocumentWithRevisions } from "@/types/document";

const summaryClass = "cursor-pointer text-sm text-muted hover:text-foreground";

// What the head contractor can do with one document. The page decides what to offer from
// the tender's state and the user's role; the database checks the same rules again.
export function DocumentControls({ tenderId, doc, packages, canEdit, canRevise, canDelete, canWithdraw }: {
  tenderId: string;
  doc: DocumentWithRevisions;
  packages: { id: string; name: string }[];
  canEdit: boolean; // draft, or open
  canRevise: boolean; // draft tender, or open with a draft addendum that has no file for this
  canDelete: boolean; // draft only
  canWithdraw: boolean; // admin, published and not cancelled
}) {
  const hidden = (
    <>
      <input type="hidden" name="tenderId" value={tenderId} />
      <input type="hidden" name="documentId" value={doc.id} />
    </>
  );
  const applied = packages.filter((pkg) => doc.packageIds.includes(pkg.id));
  const shown = [doc.current, ...doc.earlier].filter((revision) => !revision.withdrawnAt);

  return (
    <div className="mt-3 flex flex-col gap-2">
      <p className="text-sm">
        <span className="text-muted">Applies to: </span>
        {applied.length === 0 ? "Whole tender" : applied.map((pkg) => pkg.name).join(", ")}
      </p>

      {canEdit && !doc.withdrawnAt && (
        <>
          <details>
            <summary className={summaryClass}>Edit details and packages</summary>
            <ActionForm resetKey={doc.updatedAt} success="Document saved." action={editDocument} className="mt-3 flex flex-col gap-3">
              {hidden}
              <input type="hidden" name="updatedAt" value={doc.updatedAt} />
              <div className="grid gap-3 sm:grid-cols-2">
                <DocumentFields doc={doc} />
              </div>
              <PackageChecks packages={packages} selected={doc.packageIds} />
              <div><button type="submit" className={buttonClass}>Save document</button></div>
            </ActionForm>
          </details>
          {canRevise && (
            <details>
              <summary className={summaryClass}>Upload a new revision</summary>
              <UploadDocumentForm tenderId={tenderId} revisionOf={{ id: doc.id, currentLabel: doc.current.label }} />
            </details>
          )}
        </>
      )}

      {canDelete && (
        <details>
          <summary className={summaryClass}>Delete document</summary>
          <p className="mt-2 text-sm text-muted">
            This removes the document and every revision of it. It cannot be undone.
          </p>
          <ActionForm action={deleteDocument} className="mt-2">
            {hidden}
            <button type="submit" className={buttonClass}>Confirm delete document</button>
          </ActionForm>
        </details>
      )}

      {canWithdraw && !doc.withdrawnAt && (
        <details>
          <summary className={summaryClass}>Withdraw</summary>
          <p className="mt-2 text-sm text-muted">
            For a file that should not have been sent. Subcontractors can no longer open it, but
            copies already downloaded cannot be recalled. It cannot be undone.
            {shown.length > 1 && " If you withdraw the current revision, the one before it becomes current."}
          </p>
          <ActionForm key={doc.updatedAt} action={withdrawDocument} className="mt-2 flex flex-wrap items-end gap-2">
            {hidden}
            <label className="block">
              <span className="mb-1 block text-sm text-muted">What to withdraw</span>
              <select name="revisionId" defaultValue="" className={fieldClass}>
                <option value="">The whole document</option>
                {shown.map((revision) => (
                  <option key={revision.id} value={revision.id}>Revision {revision.label} only</option>
                ))}
              </select>
            </label>
            <button type="submit" className={buttonClass}>Confirm withdraw</button>
          </ActionForm>
        </details>
      )}
    </div>
  );
}
