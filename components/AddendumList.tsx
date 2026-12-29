import { formatDateTime } from "@/lib/format";
import type { Addendum } from "@/types/addendum";

// The issued addenda, as both head contractors and subcontractors see them.
export function AddendumList({ addenda, packages }: {
  addenda: Addendum[];
  packages: { id: string; name: string }[];
}) {
  return (
    <ul className="flex flex-col gap-3">
      {addenda.map((addendum) => (
        <li key={addendum.id} id={`addendum-${addendum.id}`} className="scroll-mt-6 rounded-card border border-border bg-surface p-5">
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
        </li>
      ))}
    </ul>
  );
}
