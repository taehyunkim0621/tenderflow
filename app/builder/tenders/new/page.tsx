import { Suspense } from "react";
import Link from "next/link";
import { NewTenderForm } from "@/components/builder/NewTenderForm";
import { SiteHeader } from "@/components/SiteHeader";
import { getProjectChoices } from "@/lib/builder/queries";
import { getCurrentHeadContractor } from "@/lib/current-organisation";

export const metadata = {
  title: "New tender | TenderFlow",
};

export default function NewTenderPage() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-3xl flex-1 px-6 py-10">
        <Link href="/builder" className="text-sm text-muted hover:text-foreground">← Back to dashboard</Link>
        <h1 className="mt-4 text-3xl font-bold">New tender</h1>
        <p className="mt-2 text-muted">Saved as a draft. Subcontractors cannot see it.</p>
        <div className="mt-6 rounded-card border border-border bg-surface p-6">
          <Suspense fallback={<p className="text-muted">Loading…</p>}>
            <NewTenderContent />
          </Suspense>
        </div>
      </main>
    </>
  );
}

async function NewTenderContent() {
  const company = await getCurrentHeadContractor();
  return <NewTenderForm projects={await getProjectChoices(company.id)} />;
}
