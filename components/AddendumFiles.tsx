import { FileLinks } from "@/components/DocumentList";
import type { AddendumFile } from "@/lib/documents";

// The files one addendum brought, each saying whether it is new or a revision, and whether
// a later revision has replaced it since.
export function AddendumFiles({ files, currentRevisionIds }: {
  files: AddendumFile[];
  currentRevisionIds: Set<string>;
}) {
  if (files.length === 0) {
    return <p className="mt-2 text-sm text-muted">No documents with this addendum.</p>;
  }
  return (
    <ul className="mt-2 flex flex-col gap-2">
      {files.map(({ title, revision }) => (
        <li
          key={revision.id}
          className="flex flex-wrap items-center justify-between gap-3 rounded-md bg-surface-muted px-3 py-2 text-sm"
        >
          <div className="min-w-48 grow">
            <span className="mr-2 rounded border border-border bg-surface px-1.5 py-0.5 text-xs font-medium">
              {revision.sequence === 1 ? "New" : "Revised"}
            </span>
            <span className="font-medium">{title}</span>
            <span className="text-muted">
              {" "}· Revision {revision.label}
              {!currentRevisionIds.has(revision.id) && " (since replaced)"}
            </span>
          </div>
          <FileLinks revision={revision} />
        </li>
      ))}
    </ul>
  );
}
