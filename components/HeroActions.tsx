import Link from "next/link";
import { findCurrentOrganisation } from "@/lib/current-organisation";

const primaryClass =
  "rounded-md bg-accent px-6 py-3 font-semibold text-accent-foreground hover:opacity-90";
const secondaryClass =
  "rounded-md border border-border bg-surface px-6 py-3 font-semibold hover:bg-surface-muted";

// The two big buttons on the homepage. A server component: which pair to show depends on
// whether someone is logged in, and what kind of company they belong to.
export async function HeroActions() {
  const organisation = await findCurrentOrganisation();

  let buttons = [
    { href: "/tenders", label: "Browse tenders" },
    { href: "/my-tenders", label: "My Tenders" },
  ];
  if (organisation === "signed-out") {
    buttons = [
      { href: "/signup", label: "Get started" },
      { href: "/login", label: "Log in" },
    ];
  } else if (organisation !== "no-company" && organisation.type === "HEAD_CONTRACTOR") {
    buttons = [
      { href: "/builder", label: "Dashboard" },
      { href: "/team", label: "Team" },
    ];
  }
  const [primary, secondary] = buttons;

  return (
    <div className="flex flex-col items-center justify-center gap-3 sm:flex-row">
      <Link href={primary.href} className={primaryClass}>
        {primary.label}
      </Link>
      <Link href={secondary.href} className={secondaryClass}>
        {secondary.label}
      </Link>
    </div>
  );
}
