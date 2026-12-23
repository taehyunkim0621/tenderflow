import { Suspense } from "react";
import Link from "next/link";
import { AuthNav } from "@/components/AuthNav";

export function SiteHeader() {
  return (
    <header className="border-b border-border bg-surface">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-6">
        <Link href="/" className="text-xl font-bold text-primary">
          TenderFlow
        </Link>

        <nav className="flex items-center gap-3 text-sm font-medium">
          <Link
            href="/tenders"
            className="rounded-md px-4 py-2 text-foreground hover:bg-surface-muted"
          >
            Noticeboard
          </Link>
          <Link
            href="/my-tenders"
            className="rounded-md px-4 py-2 text-foreground hover:bg-surface-muted"
          >
            My Tenders
          </Link>
          <Link
            href="/team"
            className="rounded-md px-4 py-2 text-foreground hover:bg-surface-muted"
          >
            Team
          </Link>
          <Suspense fallback={null}>
            <AuthNav />
          </Suspense>
        </nav>
      </div>
    </header>
  );
}
