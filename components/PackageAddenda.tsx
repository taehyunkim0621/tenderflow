import { AddendumFiles } from "@/components/AddendumFiles";
import type { AddendumFile } from "@/lib/documents";
import { formatDateTime } from "@/lib/format";
import type { Addendum } from "@/types/addendum";

// The addenda affecting one package, folded into a single box. <details> is plain HTML
// that opens and closes by itself, so this needs no JavaScript of ours.
export function PackageAddenda({ packageId, addenda, files, currentRevisionIds, sinceQuote, settled }: {
  packageId: string;
  addenda: Addendum[]; // the ones affecting this package, newest first
  files: Map<string, AddendumFile[]>; // by addendum id
  currentRevisionIds: Set<string>;
  sinceQuote: Addendum[]; // issued after the company's current quote
  settled: boolean; // the package already has a final outcome
}) {
  if (addenda.length === 0) return null;
  // Red means "act": something was issued after your quote and there is still no outcome.
  const urgent = sinceQuote.length > 0 && !settled;
  return (
    <details className={`mt-3 rounded-md border ${urgent ? "border-status-closing-fg/40" : "border-border"}`}>
      <summary className={`cursor-pointer rounded-md px-3 py-2 text-sm font-medium ${urgent ? "bg-status-closing-bg text-status-closing-fg" : "bg-surface-muted"}`}>
        {addenda.length === 1 ? "1 addendum" : `${addenda.length} addenda`} for this package
        <span className="font-normal">
          {" "}·{" "}
          {sinceQuote.length > 0
            ? `${sinceQuote.length} issued after your quote`
            : `latest ${formatDateTime(addenda[0].issuedAt!)}`}
        </span>
      </summary>
      <ul className="divide-y divide-border px-3">
        {addenda.map((addendum) => (
          <li key={addendum.id} id={`addendum-${packageId}-${addendum.number}`} className="py-3">
            <p className="text-sm font-semibold">
              Addendum {addendum.number}: {addendum.title}
              {sinceQuote.some((a) => a.id === addendum.id) && (
                <span className="ml-2 rounded bg-status-closing-bg px-1.5 py-0.5 text-xs font-medium text-status-closing-fg">
                  After your quote
                </span>
              )}
            </p>
            <p className="text-xs text-muted">Issued {formatDateTime(addendum.issuedAt!)}</p>
            <p className="mt-1 text-sm whitespace-pre-line">{addendum.description}</p>
            <AddendumFiles
              // Only the files meant for this package, or for the whole tender.
              files={(files.get(addendum.id) ?? []).filter(
                (file) => file.packageIds.length === 0 || file.packageIds.includes(packageId),
              )}
              currentRevisionIds={currentRevisionIds}
            />
          </li>
        ))}
      </ul>
    </details>
  );
}
