import Link from "next/link";
import { SiteHeader } from "@/components/SiteHeader";

// Plain data kept above the component. The page below turns it into HTML with .map()
const steps = [
  {
    title: "Discover",
    description: "Browse the noticeboard and filter by trade, location and value.",
  },
  {
    title: "Review",
    description: "Open a tender, check its trade packages and download documents.",
  },
  {
    title: "Respond",
    description: "Save a tender, show interest or reply to an invitation.",
  },
  {
    title: "Track",
    description: "Follow every tender from interested to quoting to quoted.",
  },
];

export default function Home() {
  return (
    <>
      <SiteHeader />

      <main className="flex-1">
        {/* Hero */}
        <section className="mx-auto max-w-6xl px-6 py-24 text-center">
          <h1 className="mx-auto max-w-3xl text-4xl font-bold tracking-tight sm:text-5xl">
            Find construction tenders. Track every quote.
          </h1>
          <p className="mx-auto mt-6 max-w-2xl text-lg text-muted">
            TenderFlow helps subcontractors discover tender opportunities,
            review trade packages and documents, and keep track of what they
            are quoting, all in one place.
          </p>
          <div className="mt-10 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Link
              href="/signup"
              className="rounded-md bg-accent px-6 py-3 font-semibold text-accent-foreground hover:opacity-90"
            >
              Get started
            </Link>
            <Link
              href="/login"
              className="rounded-md border border-border bg-surface px-6 py-3 font-semibold hover:bg-surface-muted"
            >
              Log in
            </Link>
          </div>
        </section>

        {/* How it works */}
        <section className="border-y border-border bg-surface">
          <div className="mx-auto max-w-6xl px-6 py-16">
            <h2 className="text-center text-2xl font-bold">How it works</h2>
            <ol className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
              {steps.map((step, index) => (
                <li
                  key={step.title}
                  className="rounded-card border border-border bg-background p-6"
                >
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-primary text-sm font-bold text-primary-foreground">
                    {index + 1}
                  </span>
                  <h3 className="mt-4 text-lg font-semibold">{step.title}</h3>
                  <p className="mt-2 text-sm text-muted">{step.description}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>
      </main>

      <footer className="py-8 text-center text-sm text-muted">
        TenderFlow. A learning project.
      </footer>
    </>
  );
}
