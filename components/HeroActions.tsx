import Link from "next/link";
import { createClient } from "@/lib/supabase/server";

const primaryClass =
  "rounded-md bg-accent px-6 py-3 font-semibold text-accent-foreground hover:opacity-90";
const secondaryClass =
  "rounded-md border border-border bg-surface px-6 py-3 font-semibold hover:bg-surface-muted";

// The two big buttons on the homepage. A server component: it checks the session
// itself, the same way the header (AuthNav) does.
export async function HeroActions() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();

  // data is empty when nobody is logged in.
  const [primary, secondary] = data
    ? [
        { href: "/tenders", label: "Browse tenders" },
        { href: "/my-tenders", label: "My Tenders" },
      ]
    : [
        { href: "/signup", label: "Get started" },
        { href: "/login", label: "Log in" },
      ];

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
