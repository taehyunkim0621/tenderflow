import { Suspense } from "react";
import Link from "next/link";
import { showsDocumentChange } from "@/lib/tenders";
import { MyTenderStatusBadge } from "@/components/MyTenderStatusBadge";
import { SavedTenderList } from "@/components/SavedTenderList";
import { SiteHeader } from "@/components/SiteHeader";
import { getCurrentSubcontractorId } from "@/lib/current-organisation";
import { formatDate, myTenderBucketLabels, tradeLabels } from "@/lib/format";
import { countByBucket, getMyTenders, MY_TENDER_BUCKETS } from "@/lib/my-tenders";
import { getMyResults } from "@/lib/results";
import { firstValue, pickAllowed } from "@/lib/search-params";

export const metadata = {
  title: "My Tenders | TenderFlow",
};

export default function MyTendersPage({ searchParams }: PageProps<"/my-tenders">) {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-10">
        <h1 className="text-3xl font-bold">My Tenders</h1>
        <p className="mt-2 text-muted">The tenders you have saved and the trade packages you are following or invited to.</p>

        <Suspense fallback={<p className="mt-8 text-muted">Loading your tenders…</p>}>
          <MyTendersContent searchParams={searchParams} />
        </Suspense>
      </main>
    </>
  );
}

async function MyTendersContent({
  searchParams,
}: {
  searchParams: PageProps<"/my-tenders">["searchParams"];
}) {
  const params = await searchParams;

  // ?view=saved shows the watchlist. Anything else shows the tracked packages.
  if (firstValue(params.view) === "saved") {
    return (
      <>
        <ViewTabs saved />
        <SavedTenderList />
      </>
    );
  }

  // ?status=QUOTING -> "QUOTING". Anything unrecognised is ignored (shows all).
  const status = pickAllowed(MY_TENDER_BUCKETS, firstValue(params.status));

  const rows = await getMyTenders(await getCurrentSubcontractorId(), await getMyResults());
  const counts = countByBucket(rows);
  const visibleRows = status ? rows.filter((row) => row.bucket === status) : rows;

  return (
    <>
      <ViewTabs saved={false} />

      {/* Summary tiles: each one is a link that sets ?status= in the URL */}
      <nav
        aria-label="Filter by status"
        className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-5"
      >
        <SummaryTile href="/my-tenders" label="All" count={rows.length} active={!status} />
        {MY_TENDER_BUCKETS.map((bucket) => (
          <SummaryTile
            key={bucket}
            href={`/my-tenders?status=${bucket}`}
            label={myTenderBucketLabels[bucket]}
            count={counts[bucket]}
            active={status === bucket}
          />
        ))}
      </nav>

      {rows.length === 0 ? (
        <p className="mt-8 rounded-card border border-border bg-surface p-6 text-center text-muted">
          You aren&apos;t tracking or invited to any packages yet.{" "}
          <Link href="/tenders" className="font-medium text-primary underline">
            Browse the noticeboard
          </Link>
          .
        </p>
      ) : visibleRows.length === 0 ? (
        <p className="mt-8 rounded-card border border-border bg-surface p-6 text-center text-muted">
          No packages with this status.
        </p>
      ) : (
        <>
          {/* Phones get one card per package; "md:hidden" removes them on wider screens. */}
          <ul className="mt-8 flex flex-col gap-3 md:hidden">
            {visibleRows.map((row) => (
              <li
                key={row.tradePackage.id}
                className="rounded-card border border-border bg-surface p-4 text-sm"
              >
                <Link href={`/tenders/${row.tender.id}`} className="text-base font-semibold underline">
                  {row.tender.project.name}
                </Link>
                <p className="text-muted">{row.tender.headContractor.name}</p>
                <p className="mt-2">
                  {row.tradePackage.name} · {tradeLabels[row.tradePackage.trade]}
                </p>
                <p className="text-muted">Quote due {formatDate(row.tradePackage.quoteDueAt)}</p>
                <div className="mt-2">
                  <RowStatus row={row} />
                </div>
              </li>
            ))}
          </ul>
          <div className="mt-8 hidden overflow-x-auto md:block rounded-card border border-border bg-surface">
            <table className="w-full whitespace-nowrap text-left text-sm">
              <thead className="bg-surface-muted text-muted">
                <tr>
                  <th className="px-4 py-3 font-medium">Project</th>
                  <th className="px-4 py-3 font-medium">Head contractor</th>
                  <th className="px-4 py-3 font-medium">Package</th>
                  <th className="px-4 py-3 font-medium">Quote due</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {visibleRows.map((row) => (
                  <tr key={row.tradePackage.id} className="border-t border-border">
                    <td className="px-4 py-3 font-medium">
                      <Link href={`/tenders/${row.tender.id}`} className="hover:underline">
                        {row.tender.project.name}
                      </Link>
                    </td>
                    <td className="px-4 py-3">{row.tender.headContractor.name}</td>
                    <td className="px-4 py-3">
                      {row.tradePackage.name}
                      <span className="block text-xs text-muted">
                        {tradeLabels[row.tradePackage.trade]}
                      </span>
                    </td>
                    <td className="px-4 py-3">{formatDate(row.tradePackage.quoteDueAt)}</td>
                    <td className="px-4 py-3">
                      <RowStatus row={row} />
                    </td>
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

// The status badge and any warnings, shared by the card and the table row.
function RowStatus({ row }: { row: Awaited<ReturnType<typeof getMyTenders>>[number] }) {
  return (
    <>
      <MyTenderStatusBadge bucket={row.bucket} outcome={row.outcome} />
      {/* The status records how far you got; this says what became of the tender. */}
      {showsDocumentChange(row.tender, row.tradePackage) && (
        <span className="mt-1 block text-xs font-medium text-status-closing-fg">
          Documents changed {formatDate(row.tradePackage.documentsChangedAt!)}
        </span>
      )}
      {row.tender.status === "CANCELLED" && (
        <span className="mt-1 block text-xs font-medium text-status-closing-fg">
          Tender cancelled
        </span>
      )}
    </>
  );
}

// Two links that switch between the two lists. The URL remembers which one is open,
// so no React state (and no "use client") is needed.
function ViewTabs({ saved }: { saved: boolean }) {
  const tabClass = (active: boolean) =>
    `border-b-2 px-4 py-2 text-sm font-medium ${
      active ? "border-primary" : "border-transparent text-muted hover:text-foreground"
    }`;

  return (
    <nav aria-label="My Tenders views" className="mt-6 flex gap-2 border-b border-border">
      <Link href="/my-tenders" aria-current={saved ? undefined : "page"} className={tabClass(!saved)}>
        Tracked packages
      </Link>
      <Link
        href="/my-tenders?view=saved"
        aria-current={saved ? "page" : undefined}
        className={tabClass(saved)}
      >
        Saved tenders
      </Link>
    </nav>
  );
}

type SummaryTileProps = {
  href: string;
  label: string;
  count: number;
  active: boolean; // is this the filter currently applied?
};

function SummaryTile({ href, label, count, active }: SummaryTileProps) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`rounded-card border p-4 hover:bg-surface-muted ${
        active ? "border-primary bg-surface-muted" : "border-border bg-surface"
      }`}
    >
      <span className="block text-2xl font-bold">{count}</span>
      <span className="text-sm text-muted">{label}</span>
    </Link>
  );
}
