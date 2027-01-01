import { Suspense } from "react";
import Link from "next/link";
import { ActionForm } from "@/components/ActionForm";
import { SiteHeader } from "@/components/SiteHeader";
import { resetPassword } from "@/lib/auth/actions";
import { firstValue } from "@/lib/search-params";

export const metadata = {
  title: "Choose a new password | TenderFlow",
};

// Where the emailed link lands: /auth/reset?token_hash=...
export default function ResetPasswordPage({ searchParams }: PageProps<"/auth/reset">) {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-md flex-1 px-6 py-16">
        <h1 className="text-3xl font-bold">Choose a new password</h1>
        <div className="mt-8 rounded-card border border-border bg-surface p-6">
          <Suspense fallback={<p className="text-muted">Loading…</p>}>
            <ResetForm searchParams={searchParams} />
          </Suspense>
        </div>
        <p className="mt-6 text-center text-sm text-muted">
          Link not working?{" "}
          <Link href="/auth/forgot" className="font-medium text-primary underline">
            Ask for a new one
          </Link>
        </p>
      </main>
    </>
  );
}

async function ResetForm({
  searchParams,
}: {
  searchParams: PageProps<"/auth/reset">["searchParams"];
}) {
  const tokenHash = firstValue((await searchParams).token_hash);
  if (!tokenHash) {
    return <p className="text-sm">This link is incomplete. Open it again from the email.</p>;
  }
  return (
    <ActionForm action={resetPassword} className="flex flex-col gap-3">
      <input type="hidden" name="tokenHash" value={tokenHash} />
      <div>
        <label htmlFor="password" className="mb-1 block text-sm text-muted">
          New password
        </label>
        <input
          id="password"
          name="password"
          type="password"
          required
          minLength={8}
          autoComplete="new-password"
          className="w-full rounded-md border border-border bg-surface px-3 py-2 text-sm"
        />
        <p className="mt-1 text-xs text-muted">At least 8 characters.</p>
      </div>
      <button
        type="submit"
        className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary-hover"
      >
        Save password
      </button>
    </ActionForm>
  );
}
