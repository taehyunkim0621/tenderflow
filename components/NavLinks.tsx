import Link from "next/link";
import { findCurrentOrganisation } from "@/lib/current-organisation";
import { getUnreadCount } from "@/lib/notifications/queries";

const subcontractorLinks = [
  { href: "/tenders", label: "Noticeboard" },
  { href: "/my-tenders", label: "My Tenders" },
  { href: "/notifications", label: "Notifications" },
  { href: "/company", label: "Company" },
  { href: "/team", label: "Team" },
];

const headContractorLinks = [
  { href: "/builder", label: "Dashboard" },
  { href: "/builder/subcontractors", label: "Subcontractors" },
  { href: "/builder/company", label: "Company" },
  { href: "/team", label: "Team" },
];

// The header's page links. Which ones depends on who is looking, so this is worked out per
// request (SiteHeader wraps it in <Suspense>). This only decides what to SHOW: each page
// checks access itself.
export async function NavLinks() {
  const organisation = await findCurrentOrganisation();
  // Signed out, or no company: every one of these pages would turn them away.
  if (typeof organisation === "string") return null;
  const isHeadContractor = organisation.type === "HEAD_CONTRACTOR";

  // Only subcontractor companies are sent notifications.
  const unread = isHeadContractor ? 0 : await getUnreadCount();

  return (isHeadContractor ? headContractorLinks : subcontractorLinks).map((link) => (
    <Link
      key={link.href}
      href={link.href}
      className="rounded-md px-2 py-2 text-foreground hover:bg-surface-muted sm:px-4"
    >
      {link.label}
      {link.href === "/notifications" && unread > 0 && (
        <span className="ml-1.5 rounded-full bg-primary px-1.5 py-0.5 text-xs text-primary-foreground">
          {unread}
          <span className="sr-only"> unread</span>
        </span>
      )}
    </Link>
  ));
}
