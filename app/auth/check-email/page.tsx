import { Suspense } from "react";
import Link from "next/link";
import { ActionForm } from "@/components/ActionForm";
import { SiteHeader } from "@/components/SiteHeader";
import { resendConfirmation } from "@/lib/auth/actions";
import { firstValue } from "@/lib/search-params";

export const metadata = {
  title: "Check your email | TenderFlow",
};

// Shown after signing up, or on logging in before the address is confirmed.
// It is its own page because signing up uses up a team invite, so the invite page
// could no longer show the message.
export default function CheckEmailPage({ searchParams }: PageProps<"/auth/check-email">) {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-md flex-1 px-6 py-16">
        <h1 className="text-3xl font-bold">Check your email</h1>
        <div className="mt-8 rounded-card border border-border bg-surface p-6 text-sm">
          <Suspense fallback={<p className="text-muted">Loading…</p>}>
            <Message searchParams={searchParams} />
          </Suspense>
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

async function Message({
  searchParams,
}: {
  searchParams: PageProps<"/auth/check-email">["searchParams"];
}) {
  const email = firstValue((await searchParams).email) ?? "";

  return (
    <div className="flex flex-col gap-3">
      <p>
        Confirm your email to finish setting up your account. We sent a link to{" "}
        <strong>{email || "your address"}</strong>. Check your spam folder too.
      </p>
      <p className="text-muted">
        Already have an account with this address? No new email is sent.{" "}
        <Link href="/login" className="font-medium text-primary underline">
          Log in instead
        </Link>
        .
      </p>
      {email && (
        <ActionForm action={resendConfirmation} success="Sent, if that address is waiting">
          <input type="hidden" name="email" value={email} />
          <button
            type="submit"
            className="rounded-md border border-border px-4 py-2 font-medium hover:bg-surface-muted"
          >
            Send it again
          </button>
        </ActionForm>
      )}
    </div>
  );
}
