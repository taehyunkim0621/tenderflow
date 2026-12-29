import { AddendumFiles } from "@/components/AddendumFiles";
import type { AddendumFile } from "@/lib/documents";
import { formatDateTime } from "@/lib/format";
import type { Addendum } from "@/types/addendum";

// The issued addenda, as both head contractors and subcontractors see them.
export function AddendumList({ addenda, packages, files, currentRevisionIds }: {
  addenda: Addendum[];
  packages: { id: string; name: string }[];
  files: Map<string, AddendumFile[]>; // by addendum id
  currentRevisionIds: Set<string>;
}) {
  return (
    <ul className="flex flex-col gap-3">
      {addenda.map((addendum) => (
        <li key={addendum.id} className="rounded-card border border-border bg-surface p-5">
          <h3 className="font-semibold">
            Addendum {addendum.number}: {addendum.title}
          </h3>
          <p className="mt-1 text-xs text-muted">
            Issued {formatDateTime(addendum.issuedAt!)} · Applies to:{" "}
            {addendum.packageIds.length === 0
              ? "the whole tender"
              : packages
                  .filter((pkg) => addendum.packageIds.includes(pkg.id))
                  .map((pkg) => pkg.name)
                  .join(", ")}
          </p>
          {/* whitespace-pre-line keeps the line breaks the author typed. */}
          <p className="mt-2 text-sm whitespace-pre-line">{addendum.description}</p>
          <AddendumFiles files={files.get(addendum.id) ?? []} currentRevisionIds={currentRevisionIds} />
        </li>
      ))}
    </ul>
  );
}
