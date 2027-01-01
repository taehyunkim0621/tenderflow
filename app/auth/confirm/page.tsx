import { Suspense } from "react";
import Link from "next/link";
import { ActionForm } from "@/components/ActionForm";
import { SiteHeader } from "@/components/SiteHeader";
import { confirmEmail, resendConfirmation } from "@/lib/auth/actions";
import { firstValue } from "@/lib/search-params";

export const metadata = {
  title: "Confirm your email | TenderFlow",
};

const buttonClass =
  "w-full rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary-hover";

// Where the emailed link lands: /auth/confirm?token_hash=...
// Opening the page changes nothing, because mail scanners open links. The button confirms.
export default function ConfirmPage({ searchParams }: PageProps<"/auth/confirm">) {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-md flex-1 px-6 py-16">
        <h1 className="text-3xl font-bold">Confirm your email</h1>
        <div className="mt-8 rounded-card border border-border bg-surface p-6">
          <Suspense fallback={<p className="text-muted">Loading…</p>}>
            <ConfirmForm searchParams={searchParams} />
          </Suspense>
        </div>

        <div className="mt-8 rounded-card border border-border bg-surface p-6">
          <p className="mb-3 text-sm text-muted">Link not working? Ask for a new one.</p>
          <ActionForm
            action={resendConfirmation}
            success="Sent, if that address is waiting"
            className="flex flex-col gap-3"
          >
            <input
              name="email"
              type="email"
              required
              aria-label="Email"
              placeholder="Your email"
              autoComplete="email"
              className="w-full rounded-md border border-border bg-surface px-3 py-2 text-sm"
            />
            <button type="submit" className="rounded-md border border-border px-4 py-2 text-sm font-medium hover:bg-surface-muted">
              Send a new link
            </button>
          </ActionForm>
        </div>

        <p className="mt-6 text-center text-sm text-muted">
          Already confirmed?{" "}
          <Link href="/login" className="font-medium text-primary underline">
            Log in
          </Link>
        </p>
      </main>
    </>
  );
}

async function ConfirmForm({
  searchParams,
}: {
  searchParams: PageProps<"/auth/confirm">["searchParams"];
}) {
  const tokenHash = firstValue((await searchParams).token_hash);
  if (!tokenHash) {
    return <p className="text-sm">This link is incomplete. Open it again from the email.</p>;
  }
  return (
    <ActionForm action={confirmEmail}>
      <input type="hidden" name="tokenHash" value={tokenHash} />
      <button type="submit" className={buttonClass}>
        Confirm my email
      </button>
    </ActionForm>
  );
}
