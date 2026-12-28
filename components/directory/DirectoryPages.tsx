import Link from "next/link";
import { buttonClass } from "@/components/builder/fields";
import { PAGE_SIZE, type DirectoryFilters } from "@/lib/directory/queries";

export function DirectoryPages({ path, filters, total }: {
  path: string;
  filters: DirectoryFilters;
  total: number;
}) {
  const pages = Math.ceil(total / PAGE_SIZE);
  if (pages <= 1) return null;

  // Empty values are kept: on the invite page an empty "trade" means "any", while a missing
  // one means "use the package's trade".
  const href = (page: number) =>
    `${path}?${new URLSearchParams({ trade: filters.trade ?? "", state: filters.state ?? "", q: filters.q ?? "", page: String(page) })}`;

  return (
    <nav aria-label="Pages" className="mt-6 flex items-center gap-3 text-sm">
      {filters.page > 1 && <Link href={href(filters.page - 1)} className={buttonClass}>Previous</Link>}
      <span className="text-muted">Page {filters.page} of {pages}</span>
      {filters.page < pages && <Link href={href(filters.page + 1)} className={buttonClass}>Next</Link>}
    </nav>
  );
}
