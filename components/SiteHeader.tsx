import { Suspense } from "react";
import Link from "next/link";
import { AuthNav } from "@/components/AuthNav";

const links = [
  { href: "/tenders", label: "Noticeboard" },
  { href: "/my-tenders", label: "My Tenders" },
  { href: "/team", label: "Team" },
];

export function SiteHeader() {
  return (
    <header className="border-b border-border bg-surface">
      {/* flex-wrap: when there isn't room for one row (a phone), the links drop below the name. */}
      <div className="mx-auto flex min-h-16 max-w-6xl flex-wrap items-center justify-between gap-x-4 px-4 py-2 sm:px-6">
        <Link href="/" className="text-xl font-bold text-primary">
          TenderFlow
        </Link>

        <nav className="flex flex-wrap items-center gap-x-1 text-sm font-medium whitespace-nowrap sm:gap-x-3">
          {links.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="rounded-md px-2 py-2 text-foreground hover:bg-surface-muted sm:px-4"
            >
              {link.label}
            </Link>
          ))}
          <Suspense fallback={null}>
            <AuthNav />
          </Suspense>
        </nav>
      </div>
    </header>
  );
}
