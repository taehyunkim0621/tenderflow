import { Suspense } from "react";
import { SiteHeader } from "@/components/SiteHeader";
import { getCurrentHeadContractor } from "@/lib/current-organisation";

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

  return (
    <>
      <p className="mt-2 text-muted">{company.name}</p>
      <p className="mt-8 rounded-card border border-border bg-surface p-6 text-center text-muted">
        Creating tenders is coming next. You can invite your colleagues from the Team page now.
      </p>
    </>
  );
}
