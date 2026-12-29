import type { ReactNode } from "react";
import { documentCategoryLabels, formatDate, formatFileSize } from "@/lib/format";
import type { DocumentRevision, DocumentWithRevisions } from "@/types/document";

type DocumentListProps = {
  documents: DocumentWithRevisions[];
  // Extra controls under each document: a function that is given the document.
  // Only the head contractor page passes it.
  controls?: (document: DocumentWithRevisions) => ReactNode;
};

const linkClass =
  "rounded-md border border-border bg-surface px-3 py-1 text-sm font-medium hover:bg-surface-muted";

// Plain links to our download route. A link must be a GET request, so this is not a form.
// "View" opens a new tab; "Download" saves the file.
export function FileLinks({ revision }: { revision: DocumentRevision }) {
  return (
    <div className="flex shrink-0 gap-2">
      <a
        href={`/documents/${revision.id}`}
        target="_blank"
        rel="noopener noreferrer"
        className={linkClass}
      >
        View
      </a>
      <a href={`/documents/${revision.id}?download=1`} className={linkClass}>
        Download
      </a>
    </div>
  );
}

// A list of documents, each showing its CURRENT revision, with older revisions tucked
// into a "show earlier revisions" section. A server component: it only displays data.
export function DocumentList({ documents, controls }: DocumentListProps) {
  return (
    <ul className="flex flex-col gap-3">
      {documents.map((doc) => (
        <li key={doc.id} className="rounded-md border border-border bg-surface p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-48 grow">
              <p className="font-medium">{doc.title}</p>
              <p className="mt-0.5 text-sm text-muted">
                {documentCategoryLabels[doc.category]}
                {doc.documentNumber && ` · ${doc.documentNumber}`}
              </p>
              <p className="mt-1 text-sm">
                <span className="text-muted">Revision: </span>
                <span className="font-medium">{doc.current.label}</span>
                <span className="text-muted">
                  {" "}
                  · Updated {formatDate(doc.current.uploadedAt)} ·{" "}
                  {formatFileSize(doc.current.sizeBytes)}
                </span>
              </p>
              {doc.withdrawnAt && (
                <p className="mt-1 text-sm font-medium text-status-closing-fg">
                  Withdrawn {formatDate(doc.withdrawnAt)}. Subcontractors cannot see it.
                </p>
              )}
              {doc.current.note && (
                <p className="mt-1 text-sm text-muted">{doc.current.note}</p>
              )}
            </div>
            <FileLinks revision={doc.current} />
          </div>

          {doc.earlier.length > 0 && (
            <details className="mt-3 text-sm">
              <summary className="cursor-pointer text-muted hover:text-foreground">
                Earlier revisions ({doc.earlier.length})
              </summary>
              <ul className="mt-2 flex flex-col gap-2">
                {doc.earlier.map((revision) => (
                  <li
                    key={revision.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-md bg-surface-muted px-3 py-2"
                  >
                    <div className="min-w-48 grow">
                      <span className="font-medium">Revision {revision.label}</span>
                      <span className="text-muted">
                        {" "}
                        · {formatDate(revision.uploadedAt)} ·{" "}
                        {revision.withdrawnAt
                          ? `Withdrawn ${formatDate(revision.withdrawnAt)}`
                          : `Superseded: revision ${doc.current.label} is current`}
                      </span>
                    </div>
                    <FileLinks revision={revision} />
                  </li>
                ))}
              </ul>
            </details>
          )}

          {controls?.(doc)}
        </li>
      ))}
    </ul>
  );
}
