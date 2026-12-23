"use client"; // Error pages must be client components: they catch errors in the browser.

import { useEffect } from "react";
import Link from "next/link";

// Next.js shows this in place of a page that throws an error.
export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  // Keep the details for a developer. Visitors only see the friendly text below.
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className="mx-auto w-full max-w-md flex-1 px-6 py-24 text-center">
      <h1 className="text-3xl font-bold">Something went wrong</h1>
      <p className="mt-3 text-muted">We couldn&apos;t load this page. Please try again.</p>
      <div className="mt-8 flex justify-center gap-3">
        <button
          type="button"
          onClick={() => retry()} // fetches and renders the page again
          className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary-hover"
        >
          Try again
        </button>
        <Link
          href="/"
          className="rounded-md border border-border bg-surface px-4 py-2 text-sm font-medium hover:bg-surface-muted"
        >
          Go to homepage
        </Link>
      </div>
    </main>
  );
}
