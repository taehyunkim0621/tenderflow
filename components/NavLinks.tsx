import Link from "next/link";
import { findCurrentOrganisation } from "@/lib/current-organisation";

const subcontractorLinks = [
  { href: "/tenders", label: "Noticeboard" },
  { href: "/my-tenders", label: "My Tenders" },
  { href: "/company", label: "Company" },
  { href: "/team", label: "Team" },
];

const headContractorLinks = [
  { href: "/builder", label: "Dashboard" },
  { href: "/builder/subcontractors", label: "Subcontractors" },
  { href: "/team", label: "Team" },
];

// The header's page links. Which ones depends on who is looking, so this is worked out per
// request (SiteHeader wraps it in <Suspense>). This only decides what to SHOW: each page
// checks access itself.
export async function NavLinks() {
  const organisation = await findCurrentOrganisation();
  const isHeadContractor =
    typeof organisation !== "string" && organisation.type === "HEAD_CONTRACTOR";

  return (isHeadContractor ? headContractorLinks : subcontractorLinks).map((link) => (
    <Link
      key={link.href}
      href={link.href}
      className="rounded-md px-2 py-2 text-foreground hover:bg-surface-muted sm:px-4"
    >
      {link.label}
    </Link>
  ));
}
