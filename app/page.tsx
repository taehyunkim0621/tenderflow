import { Suspense } from "react";
import { HeroActions } from "@/components/HeroActions";
import { SiteHeader } from "@/components/SiteHeader";

// Plain data kept above the component. The page below turns it into HTML with .map()
const audiences = [
  {
    title: "For subcontractors",
    steps: [
      { title: "Discover", description: "Browse the noticeboard and filter by trade, location and value." },
      { title: "Review", description: "Open a tender, check its trade packages and download documents." },
      { title: "Quote", description: "Show interest or answer an invitation, then send your quote." },
      { title: "Track", description: "Follow every package from interested to quoting to quoted." },
    ],
  },
  {
    title: "For head contractors",
    steps: [
      { title: "Publish", description: "Split a project into trade packages and share its documents." },
      { title: "Invite", description: "Find subcontractors and keep them up to date with addenda." },
      { title: "Compare", description: "See the quotes for each package and choose the ones to use." },
      { title: "Bid", description: "Add your costs and margin, and keep your company documents ready." },
    ],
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
            TenderFlow helps subcontractors find work and quote on it, and helps
            head contractors collect those quotes and price their own bid.
          </p>
          {/* Which buttons to show depends on who is looking, so they load per request.
              The min-height keeps the page from jumping when they appear. */}
          <div className="mt-10 min-h-12">
            <Suspense fallback={null}>
              <HeroActions />
            </Suspense>
          </div>
        </section>

        {/* How it works */}
        <section className="border-y border-border bg-surface">
          <div className="mx-auto max-w-6xl px-6 py-16">
            <h2 className="text-center text-2xl font-bold">How it works</h2>
            {audiences.map((audience) => (
              <div key={audience.title} className="mt-10">
                <h3 className="text-lg font-semibold">{audience.title}</h3>
                <ol className="mt-4 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
                  {audience.steps.map((step, index) => (
                    <li key={step.title} className="rounded-card border border-border bg-background p-6">
                      <span className="flex h-8 w-8 items-center justify-center rounded-full bg-primary text-sm font-bold text-primary-foreground">
                        {index + 1}
                      </span>
                      <h4 className="mt-4 text-lg font-semibold">{step.title}</h4>
                      <p className="mt-2 text-sm text-muted">{step.description}</p>
                    </li>
                  ))}
                </ol>
              </div>
            ))}
            <p className="mt-6 text-sm text-muted">
              Signing up creates a subcontractor account. Head contractor accounts are set up for you.
            </p>
          </div>
        </section>
      </main>

      <footer className="py-8 text-center text-sm text-muted">
        TenderFlow. A learning project.
      </footer>
    </>
  );
}
