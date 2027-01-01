import { Suspense, type ReactNode } from "react";
import { SiteHeader } from "@/components/SiteHeader";

// The frame of a simple page: header, title, and content that loads per request.
// One place sets the width, so these pages line up with each other.
export function PageShell({ title, loading = "Loading…", children }: {
  title: string;
  loading?: string;
  children: ReactNode;
}) {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-3xl flex-1 px-6 py-10">
        <h1 className="text-3xl font-bold">{title}</h1>
        <Suspense fallback={<p className="mt-8 text-muted">{loading}</p>}>{children}</Suspense>
      </main>
    </>
  );
}
