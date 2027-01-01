"use client"; // only the browser knows the current address after you move between pages

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

// A header link that is highlighted while you are on its page, or a page inside it.
export function NavLink({ href, children }: { href: string; children: ReactNode }) {
  const pathname = usePathname(); // for example "/builder/tenders/123"
  const current =
    pathname === href ||
    // "/builder" is the dashboard: tender pages belong to it, but /builder/company does not.
    (href === "/builder"
      ? pathname.startsWith("/builder/tenders")
      : pathname.startsWith(`${href}/`));

  return (
    <Link
      href={href}
      aria-current={current ? "page" : undefined} // tells screen readers too
      className={`rounded-md px-2 py-2 hover:bg-surface-muted sm:px-4 ${current ? "bg-surface-muted text-primary" : "text-foreground"}`}
    >
      {children}
    </Link>
  );
}
