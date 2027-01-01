import { Suspense } from "react";
import Link from "next/link";
import { primaryClass } from "@/components/builder/fields";
import { SiteHeader } from "@/components/SiteHeader";
import { TenderStatusBadge } from "@/components/TenderStatusBadge";
import { getOwnTenders } from "@/lib/builder/queries";
import { getCurrentHeadContractor } from "@/lib/current-organisation";
import { formatDateTime } from "@/lib/format";
import { shownTenderStatus } from "@/lib/tenders";

export const metadata = {
  title: "Dashboard | TenderFlow",
};

export default function BuilderPage() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-10">
        <h1 className="text-3xl font-bold">Dashboard</h1>
        <Suspense fallback={<p className="mt-8 text-muted">Loading…</p>}>
          <BuilderContent />
        </Suspense>
      </main>
    </>
  );
}

async function BuilderContent() {
  const company = await getCurrentHeadContractor(); // subcontractors are sent away
  const tenders = await getOwnTenders(company.id);
  // Reading the clock is fine here: this renders per request.
  // eslint-disable-next-line react-hooks/purity
  const now = Date.now();

  return (
    <>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
        <p className="text-muted">{company.name}</p>
        <Link href="/builder/tenders/new" className={primaryClass}>New tender</Link>
      </div>

      {tenders.length === 0 ? (
        <p className="mt-8 rounded-card border border-border bg-surface p-6 text-center text-muted">
          You have no tenders yet.
        </p>
      ) : (
        <>
          {/* Phones get one card per tender; "md:hidden" removes them on wider screens. */}
          <ul className="mt-8 flex flex-col gap-3 md:hidden">
            {tenders.map((tender) => (
              <li key={tender.id} className="rounded-card border border-border bg-surface p-4 text-sm">
                <div className="flex items-start justify-between gap-3">
                  <Link href={`/builder/tenders/${tender.id}`} className="text-base font-semibold underline">
                    {tender.projectName}
                  </Link>
                  <TenderStatusBadge status={shownTenderStatus(tender, now)} />
                </div>
                <p className="mt-2 text-muted">Opens {formatDateTime(tender.opensAt)}</p>
                <p className="text-muted">Closes {formatDateTime(tender.closesAt)}</p>
                <p className="mt-2">
                  {tender.packageCount === 1 ? "1 package" : `${tender.packageCount} packages`}
                </p>
              </li>
            ))}
          </ul>
          <div className="mt-8 hidden overflow-x-auto md:block rounded-card border border-border bg-surface">
            <table className="w-full whitespace-nowrap text-left text-sm">
              <thead className="bg-surface-muted text-muted">
                <tr>
                  <th className="px-4 py-3 font-medium">Project</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium">Opens</th>
                  <th className="px-4 py-3 font-medium">Closes</th>
                  <th className="px-4 py-3 font-medium">Packages</th>
                </tr>
              </thead>
              <tbody>
                {tenders.map((tender) => (
                  <tr key={tender.id} className="border-t border-border">
                    <td className="px-4 py-3 font-medium">
                      <Link href={`/builder/tenders/${tender.id}`} className="hover:underline">
                        {tender.projectName}
                      </Link>
                    </td>
                    <td className="px-4 py-3">
                      <TenderStatusBadge status={shownTenderStatus(tender, now)} />
                    </td>
                    <td className="px-4 py-3">{formatDateTime(tender.opensAt)}</td>
                    <td className="px-4 py-3">{formatDateTime(tender.closesAt)}</td>
                    <td className="px-4 py-3">{tender.packageCount}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </>
  );
}
