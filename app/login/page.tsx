import { Suspense } from "react";
import Link from "next/link";
import { AuthForm } from "@/components/AuthForm";
import { SiteHeader } from "@/components/SiteHeader";
import { safeNextPath } from "@/lib/auth/next-path";
import { firstValue } from "@/lib/search-params";

export const metadata = {
  title: "Log in | TenderFlow",
};

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-md flex-1 px-6 py-16">
        <h1 className="text-3xl font-bold">Log in</h1>
        <p className="mt-2 text-muted">Welcome back to TenderFlow.</p>

        <div className="mt-8 rounded-card border border-border bg-surface p-6">
          {/* ?next= is only known per request. Until it is read, show the plain form. */}
          <Suspense fallback={<AuthForm mode="login" />}>
            <LoginForm searchParams={searchParams} />
          </Suspense>
        </div>

        <p className="mt-6 text-center text-sm text-muted">
          New to TenderFlow?{" "}
          <Link href="/signup" className="font-medium text-primary underline">
            Create an account
          </Link>
        </p>
      </main>
    </>
  );
}

async function LoginForm({ searchParams }: { searchParams: PageProps<"/login">["searchParams"] }) {
  const { next: wanted, error } = await searchParams;
  const next = safeNextPath(firstValue(wanted));
  return (
    <>
      {firstValue(error) === "google" && (
        <p role="alert" className="mb-4 rounded-md bg-status-closing-bg px-3 py-2 text-sm text-status-closing-fg">
          Google sign-in did not finish. Please try again.
        </p>
      )}
      <AuthForm mode="login" next={next ?? undefined} />
    </>
  );
}
