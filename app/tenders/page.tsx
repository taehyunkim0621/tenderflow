import { Suspense } from "react";
import { io } from "next/cache";
import Link from "next/link";
import { SiteHeader } from "@/components/SiteHeader";
import { TenderCard } from "@/components/TenderCard";
import { TenderFilterBar } from "@/components/TenderFilterBar";
import { getCurrentSubcontractorId } from "@/lib/current-organisation";
import { getSubcontractorActivity } from "@/lib/subcontractor-activity";
import { getNoticeboardTenders, parseTenderFilters } from "@/lib/tenders";

export const metadata = {
  title: "Tender Noticeboard | TenderFlow",
};

export default function TendersPage({ searchParams }: PageProps<"/tenders">) {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-4xl flex-1 px-6 py-10">
        <h1 className="text-3xl font-bold">Tender Noticeboard</h1>
        <p className="mt-2 text-muted">Find tenders to quote on.</p>

        <Suspense fallback={<p className="mt-8 text-muted">Loading tenders…</p>}>
          <TenderList searchParams={searchParams} />
        </Suspense>
      </main>
    </>
  );
}

// Separate async component so the page's heading can show immediately
// while this part waits for "now" and the tender data.
// `searchParams` is a Promise holding the URL's ?key=value pairs.
// It's passed down un-awaited so the page itself can still build ahead of time.
async function TenderList({
  searchParams,
}: {
  searchParams: PageProps<"/tenders">["searchParams"];
}) {
  await io(); // tells Next.js: what follows is different on every request
  const filters = parseTenderFilters(await searchParams);
  // Reading the clock is intentional: it runs per request, after io() above.
  // eslint-disable-next-line react-hooks/purity
  const now = Date.now();
  const subcontractorId = await getCurrentSubcontractorId();
  // Promise.all starts both lookups at once and waits for both to finish.
  const [tenders, activity] = await Promise.all([
    getNoticeboardTenders(filters, now),
    getSubcontractorActivity(subcontractorId),
  ]);

  return (
    <>
      <div className="mt-6">
        <TenderFilterBar filters={filters} count={tenders.length} />
      </div>

      {tenders.length === 0 ? (
        <p className="mt-3 rounded-card border border-border bg-surface p-6 text-center text-muted">
          No tenders match your search.{" "}
          <Link href="/tenders" className="font-medium text-primary underline">
            Show all open tenders
          </Link>
        </p>
      ) : (
        <div className="mt-3 flex flex-col gap-4">
          {tenders.map((tender) => (
            <TenderCard key={tender.id} tender={tender} now={now} activity={activity} />
          ))}
        </div>
      )}
    </>
  );
}
