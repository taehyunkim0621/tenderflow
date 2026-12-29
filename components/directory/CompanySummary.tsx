import Link from "next/link";
import type { ListedSubcontractor } from "@/lib/directory/queries";
import { tradeLabels } from "@/lib/format";

// A listed company's public profile.
export function CompanySummary({ company, href }: {
  company: ListedSubcontractor;
  href?: string; // given = the name links to the company's page
}) {
  return (
    <div>
      <h2 className="font-semibold">
        {href ? <Link href={href} className="hover:underline">{company.name}</Link> : company.name}
      </h2>
      <p className="mt-1 text-sm">{company.trades.map((trade) => tradeLabels[trade]).join(", ")}</p>
      <p className="text-sm text-muted">Works in {company.states.join(", ")}</p>
      {company.description && <p className="mt-2 text-sm text-muted">{company.description}</p>}
      {(company.email || company.phone) && (
        <p className="mt-2 flex flex-wrap gap-x-4 text-sm">
          {company.email && <a href={`mailto:${company.email}`} className="text-primary underline">{company.email}</a>}
          {company.phone && <span>{company.phone}</span>}
        </p>
      )}
    </div>
  );
}
