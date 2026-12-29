import { Suspense } from "react";
import Link from "next/link";
import { AutoSubmitForm, ClearFiltersButton } from "@/components/AutoSubmitForm";
import { fieldClass } from "@/components/builder/fields";
import { SubcontractorTabs } from "@/components/directory/SubcontractorTabs";
import { SiteHeader } from "@/components/SiteHeader";
import { getMySubcontractors, scoreText } from "@/lib/company-records";
import { getCurrentHeadContractor } from "@/lib/current-organisation";
import { tradeLabels } from "@/lib/format";
import { firstValue } from "@/lib/search-params";

export const metadata = {
  title: "My subcontractors | TenderFlow",
};

export default function MySubcontractorsPage({ searchParams }: PageProps<"/builder/subcontractors">) {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-4xl flex-1 px-6 py-10">
        <h1 className="text-3xl font-bold">Subcontractors</h1>
        <SubcontractorTabs current="mine" />
        <Suspense fallback={<p className="mt-8 text-muted">Loading…</p>}>
          <MyList searchParams={searchParams} />
        </Suspense>
      </main>
    </>
  );
}

async function MyList({ searchParams }: { searchParams: PageProps<"/builder/subcontractors">["searchParams"] }) {
  await getCurrentHeadContractor(); // subcontractors are sent away
  const q = firstValue((await searchParams).q)?.trim().slice(0, 200) ?? "";
  const all = await getMySubcontractors();
  // The list is only this builder's own dealings, so filtering it here is enough.
  const companies = all.filter((company) => company.name.toLowerCase().includes(q.toLowerCase()));

  if (all.length === 0) {
    return (
      <p className="mt-6 rounded-card border border-border bg-surface p-6 text-center text-muted">
        Companies appear here once you invite them, or they respond to one of your tenders.{" "}
        <Link href="/builder/subcontractors/directory" className="font-medium text-primary underline">
          Browse the directory
        </Link>
        .
      </p>
    );
  }

  return (
    <>
      <AutoSubmitForm action="/builder/subcontractors" values={{ q }} className="mt-6 flex flex-wrap items-end gap-3">
        <label className="block grow">
          <span className="mb-1 block text-sm text-muted">Company name</span>
          <input name="q" type="search" defaultValue={q} maxLength={200} className={fieldClass} />
        </label>
        <ClearFiltersButton />
      </AutoSubmitForm>

      <p className="mt-6 text-sm text-muted">
        {companies.length} {companies.length === 1 ? "company" : "companies"}
      </p>
      <ul className="mt-3 flex flex-col gap-3">
        {companies.map((company) => (
          <li key={company.organisationId} className="rounded-card border border-border bg-surface p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="font-semibold">
                <Link href={`/builder/subcontractors/${company.organisationId}`} className="hover:underline">
                  {company.name}
                </Link>
              </h2>
              {company.rating && (
                <span className="text-sm font-medium">
                  <span aria-hidden className="text-amber-500">★ </span>
                  {scoreText(company.rating, company.rated)}
                </span>
              )}
            </div>
            {company.trades.length > 0 && (
              <p className="mt-1 text-sm">
                {company.trades.map((trade) => tradeLabels[trade]).join(", ")}
                <span className="text-muted"> · {company.states.join(", ")}</span>
              </p>
            )}
            <p className="mt-1 text-sm text-muted">
              {company.packages} {company.packages === 1 ? "package" : "packages"} with you ·{" "}
              {company.awards} awarded
            </p>
          </li>
        ))}
      </ul>
    </>
  );
}
