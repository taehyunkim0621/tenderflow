import Link from "next/link";
import { SiteHeader } from "@/components/SiteHeader";
import { primaryClass } from "@/components/styles";

export const metadata = {
  title: "Page not found | TenderFlow",
};

// Next.js shows this for an address that matches no page, and when a page calls
// notFound(), such as for a tender that is not yours.
export default function NotFound() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-md flex-1 px-6 py-24 text-center">
        <h1 className="text-3xl font-bold">Page not found</h1>
        <p className="mt-3 text-muted">
          It may have been removed, or your company does not have access to it.
        </p>
        <div className="mt-8">
          {/* The home page shows the right buttons for whoever is looking. */}
          <Link href="/" className={primaryClass}>Go to homepage</Link>
        </div>
      </main>
    </>
  );
}
