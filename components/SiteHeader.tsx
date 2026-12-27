import { Suspense } from "react";
import Link from "next/link";
import { AuthNav } from "@/components/AuthNav";
import { NavLinks } from "@/components/NavLinks";

export function SiteHeader() {
  return (
    <header className="border-b border-border bg-surface">
      {/* flex-wrap: when there isn't room for one row (a phone), the links drop below the name. */}
      <div className="mx-auto flex min-h-16 max-w-6xl flex-wrap items-center justify-between gap-x-4 px-4 py-2 sm:px-6">
        <Link href="/" className="text-xl font-bold text-primary">
          TenderFlow
        </Link>

        <nav className="flex flex-wrap items-center gap-x-1 text-sm font-medium whitespace-nowrap sm:gap-x-3">
          <Suspense fallback={null}>
            <NavLinks />
          </Suspense>
          <Suspense fallback={null}>
            <AuthNav />
          </Suspense>
        </nav>
      </div>
    </header>
  );
}
