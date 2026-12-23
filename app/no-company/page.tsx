import { SiteHeader } from "@/components/SiteHeader";

export const metadata = {
  title: "No company | TenderFlow",
};

// Where a signed-in person lands after an admin removes them from their company.
export default function NoCompanyPage() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-md flex-1 px-6 py-16">
        <h1 className="text-3xl font-bold">You&apos;re no longer part of a company</h1>
        <p className="mt-3 text-muted">
          An admin removed your access. If they send you a new invite link, open it to join again.
        </p>
      </main>
    </>
  );
}
