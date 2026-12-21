import { Suspense } from "react";
import { io } from "next/cache";
import { SiteHeader } from "@/components/SiteHeader";
import { TenderCard } from "@/components/TenderCard";
import { getNoticeboardTenders } from "@/lib/tenders";

export const metadata = {
  title: "Tender Noticeboard | TenderFlow",
};

export default function TendersPage() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-10">
        <h1 className="text-3xl font-bold">Tender Noticeboard</h1>
        <p className="mt-2 text-muted">Open tenders you can quote on.</p>

        <Suspense fallback={<p className="mt-8 text-muted">Loading tenders…</p>}>
          <TenderList />
        </Suspense>
      </main>
    </>
  );
}

// Separate async component so the page's heading can show immediately
// while this part waits for "now" and the tender data.
async function TenderList() {
  await io(); // tells Next.js: what follows is different on every request
  // Reading the clock is intentional: it runs per request, after io() above.
  // eslint-disable-next-line react-hooks/purity
  const now = Date.now();
  const tenders = await getNoticeboardTenders();

  return (
    <>
      <p className="mt-8 text-sm text-muted">{tenders.length} open tenders</p>
      <div className="mt-3 flex flex-col gap-4">
        {tenders.map((tender) => (
          <TenderCard key={tender.id} tender={tender} now={now} />
        ))}
      </div>
    </>
  );
}
