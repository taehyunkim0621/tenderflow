import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SiteHeader } from "@/components/SiteHeader";
import { TenderStatusBadge } from "@/components/TenderStatusBadge";
import {
  categoryLabels,
  formatDateTime,
  formatValueRange,
  tradeLabels,
} from "@/lib/format";
import { getTenderById } from "@/lib/tenders";

export const metadata = {
  title: "Tender | TenderFlow",
};

export default function TenderDetailPage({
  params,
}: PageProps<"/tenders/[tenderId]">) {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-4xl flex-1 px-6 py-10">
        <Link href="/tenders" className="text-sm text-muted hover:text-foreground">
          ← Back to noticeboard
        </Link>

        {/* The URL's [tenderId] is only known per request, so it is read inside Suspense. */}
        <Suspense fallback={<p className="mt-8 text-muted">Loading tender…</p>}>
          <TenderDetail params={params} />
        </Suspense>
      </main>
    </>
  );
}

async function TenderDetail({
  params,
}: {
  params: PageProps<"/tenders/[tenderId]">["params"];
}) {
  const { tenderId } = await params; // e.g. "tender-docklands-apex"
  const tender = await getTenderById(tenderId);

  // Unknown id, or a draft: show the 404 page.
  if (!tender) notFound();

  const { project, headContractor, tradePackages } = tender;

  return (
    <>
      <div className="mt-6 flex items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold">{project.name}</h1>
          <p className="mt-1 text-muted">Tendered by {headContractor.name}</p>
        </div>
        <TenderStatusBadge status={tender.status} />
      </div>

      <section className="mt-8 rounded-card border border-border bg-surface p-6">
        <h2 className="text-lg font-semibold">About the project</h2>
        <p className="mt-2 text-muted">{project.description}</p>

        <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-4 text-sm sm:grid-cols-4">
          <div>
            <dt className="text-muted">Location</dt>
            <dd className="font-medium">
              {project.suburb}, {project.state}
            </dd>
          </div>
          <div>
            <dt className="text-muted">Type</dt>
            <dd className="font-medium">{categoryLabels[project.category]}</dd>
          </div>
          <div>
            <dt className="text-muted">Estimated value</dt>
            <dd className="font-medium">
              {formatValueRange(project.estimatedValueMin, project.estimatedValueMax)}
            </dd>
          </div>
          <div>
            <dt className="text-muted">Head contractor</dt>
            <dd className="font-medium">{headContractor.name}</dd>
          </div>
        </dl>
      </section>

      <section className="mt-6 rounded-card border border-border bg-surface p-6">
        <h2 className="text-lg font-semibold">Important dates</h2>
        <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-muted">Tender opened</dt>
            <dd className="font-medium">{formatDateTime(tender.opensAt)}</dd>
          </div>
          <div>
            <dt className="text-muted">Tender closes</dt>
            <dd className="font-medium">{formatDateTime(tender.closesAt)}</dd>
          </div>
        </dl>
      </section>

      <section className="mt-6">
        <h2 className="text-lg font-semibold">
          Trade packages ({tradePackages.length})
        </h2>
        <ul className="mt-3 flex flex-col gap-3">
          {tradePackages.map((pkg) => (
            <li
              key={pkg.id}
              className="rounded-card border border-border bg-surface p-5"
            >
              <div className="flex items-start justify-between gap-4">
                <h3 className="font-semibold">{pkg.name}</h3>
                <span className="shrink-0 rounded-md bg-surface-muted px-2.5 py-1 text-xs font-medium">
                  {tradeLabels[pkg.trade]}
                </span>
              </div>
              <p className="mt-2 text-sm text-muted">{pkg.description}</p>
              <p className="mt-3 text-sm">
                <span className="text-muted">Quotes due: </span>
                <span className="font-medium">{formatDateTime(pkg.quoteDueAt)}</span>
              </p>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
