import { Suspense } from "react";
import { CompanySummary } from "@/components/directory/CompanySummary";
import { DirectoryFilterForm } from "@/components/directory/DirectoryFilterForm";
import { DirectoryPages } from "@/components/directory/DirectoryPages";
import { SiteHeader } from "@/components/SiteHeader";
import { getCurrentHeadContractor } from "@/lib/current-organisation";
import { parseDirectoryFilters, searchSubcontractors } from "@/lib/directory/queries";

export const metadata = {
  title: "Subcontractors | TenderFlow",
};

export default function SubcontractorsPage({ searchParams }: PageProps<"/builder/subcontractors">) {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-4xl flex-1 px-6 py-10">
        <h1 className="text-3xl font-bold">Subcontractors</h1>
        <Suspense fallback={<p className="mt-8 text-muted">Loading…</p>}>
          <Directory searchParams={searchParams} />
        </Suspense>
      </main>
    </>
  );
}

async function Directory({ searchParams }: { searchParams: PageProps<"/builder/subcontractors">["searchParams"] }) {
  await getCurrentHeadContractor(); // subcontractors are sent away
  const filters = parseDirectoryFilters(await searchParams);
  const { companies, total } = await searchSubcontractors(filters);

  return (
    <>
      <p className="mt-2 text-muted">Companies that have chosen to be listed.</p>

      <DirectoryFilterForm action="/builder/subcontractors" filters={filters} />

      <p className="mt-6 text-sm text-muted">{total} {total === 1 ? "company" : "companies"}</p>

      {companies.length === 0 ? (
        <p className="mt-3 rounded-card border border-border bg-surface p-6 text-center text-muted">
          No listed companies match.
        </p>
      ) : (
        <ul className="mt-3 flex flex-col gap-3">
          {companies.map((company) => (
            <li key={company.organisationId} className="rounded-card border border-border bg-surface p-5">
              <CompanySummary company={company} />
            </li>
          ))}
        </ul>
      )}

      <DirectoryPages path="/builder/subcontractors" filters={filters} total={total} />
    </>
  );
}
