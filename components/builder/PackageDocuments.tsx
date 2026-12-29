import { FileLinks } from "@/components/DocumentList";
import type { DocumentWithRevisions } from "@/types/document";

// What the subcontractors for ONE package will get: its own documents plus those for the
// whole tender. Read-only; uploading and editing stay in the Documents section.
export function PackageDocuments({ own, tenderWide, waiting }: {
  own: DocumentWithRevisions[];
  tenderWide: DocumentWithRevisions[];
  waiting: number; // files for this package still in the draft addendum
}) {
  // Withdrawn documents are not sent to anyone, so they do not count.
  const forPackage = own.filter((doc) => !doc.withdrawnAt);
  const forAll = tenderWide.filter((doc) => !doc.withdrawnAt);

  return (
    <details className="mt-3 text-sm">
      <summary className="cursor-pointer text-muted hover:text-foreground">
        Documents: {forPackage.length} for this package + {forAll.length} for the whole tender
        {waiting > 0 && ` · ${waiting} waiting in the draft addendum`}
      </summary>
      {forPackage.length + forAll.length === 0 ? (
        <p className="mt-2 text-muted">
          No documents yet. Add them in the Documents section below.
        </p>
      ) : (
        <ul className="mt-2 flex flex-col gap-2">
          {[...forPackage, ...forAll].map((doc) => (
            <li
              key={doc.id}
              className="flex items-center justify-between gap-4 rounded-md bg-surface-muted px-3 py-2"
            >
              <div>
                <span className="font-medium">{doc.title}</span>
                <span className="text-muted">
                  {" "}· Revision {doc.current.label}
                  {doc.packageIds.length === 0 && " · Whole tender"}
                </span>
              </div>
              <FileLinks revision={doc.current} />
            </li>
          ))}
        </ul>
      )}
    </details>
  );
}
