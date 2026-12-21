import Link from "next/link";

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
            href="/login"
            className="rounded-md px-4 py-2 text-foreground hover:bg-surface-muted"
          >
            Log in
          </Link>
          <Link
            href="/signup"
            className="rounded-md bg-primary px-4 py-2 text-primary-foreground hover:bg-primary-hover"
          >
            Sign up
          </Link>
        </nav>
      </div>
    </header>
  );
}
