import Link from "next/link";
import { NavLink } from "@/components/NavLink";
import { logout } from "@/lib/auth/actions";
import { createClient } from "@/lib/supabase/server";

const linkClass = "rounded-md px-2 py-2 sm:px-4 text-foreground hover:bg-surface-muted";

// The right-hand side of the header: depends on who is looking at the page,
// so it can only be worked out per request (SiteHeader wraps it in <Suspense>).
export async function AuthNav() {
  const supabase = await createClient();
  // getClaims() checks the token's signature. (getSession() would just trust the cookie.)
  const { data } = await supabase.auth.getClaims();
  const email = data?.claims.email as string | undefined;

  if (!data) {
    return (
      <>
        <NavLink href="/login">Log in</NavLink>
        <Link
          href="/signup"
          className="rounded-md bg-primary px-4 py-2 text-primary-foreground hover:bg-primary-hover"
        >
          Sign up
        </Link>
      </>
    );
  }

  return (
    <>
      <NavLink href="/account">
        <span title={email}>Account</span>
      </NavLink>
      <form action={logout}>
        <button type="submit" className={linkClass}>
          Log out
        </button>
      </form>
    </>
  );
}
