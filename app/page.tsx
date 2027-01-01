import { Suspense } from "react";
import { HeroActions } from "@/components/HeroActions";
import { SiteHeader } from "@/components/SiteHeader";

// Plain data kept above the component. The page below turns it into HTML with .map()
const audiences = [
  {
    title: "For subcontractors",
    intro: "Find work and keep on top of every quote.",
    features: [
      { title: "Find tenders", description: "Search by trade, location and value, then open the documents." },
      { title: "Send quotes", description: "Answer invitations, upload your price and revise it before closing." },
      { title: "Track your work", description: "See every package as interested, quoting or quoted, and the result." },
      { title: "Ask questions", description: "Ask the builder about a tender. Other companies never see who asked." },
    ],
  },
  {
    title: "For head contractors",
    intro: "Collect quotes and put your own bid together.",
    features: [
      { title: "Publish tenders", description: "Split a project into trade packages and share its documents." },
      { title: "Invite subcontractors", description: "Send invitations, addenda and answers, by email and in the app." },
      { title: "Compare quotes", description: "See the quotes for each package side by side and choose." },
      { title: "Build your bid", description: "Add costs and margin, then create a proposal as a PDF." },
    ],
  },
];

// The life of a tender in four steps, shown under the buttons.
const steps = [
  { title: "Publish", text: "A builder splits a project into trade packages." },
  { title: "Quote", text: "Subcontractors read the documents and send a price." },
  { title: "Choose", text: "The builder compares quotes and prices the bid." },
  { title: "Award", text: "Packages are awarded, and everyone is told." },
];

export default function Home() {
  return (
    <>
      <SiteHeader />

      <main className="flex-1">
        {/* Hero */}
        <section className="mx-auto max-w-6xl px-6 pt-20 pb-16 text-center">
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
          {/* <ol>: a list where the order matters. */}
          <ol className="mt-16 grid gap-4 text-left sm:grid-cols-4">
            {steps.map((step, index) => (
              <li key={step.title} className="border-t-2 border-primary pt-3">
                <p className="font-semibold">
                  {index + 1}. {step.title}
                </p>
                <p className="mt-1 text-sm text-muted">{step.text}</p>
              </li>
            ))}
          </ol>
        </section>

        {/* Features */}
        <section className="border-y border-border bg-surface">
          <div className="mx-auto max-w-6xl px-6 py-16">
            {audiences.map((audience) => (
              <div key={audience.title} className="mb-12 last:mb-0">
                <h2 className="text-2xl font-bold">{audience.title}</h2>
                <p className="mt-1 text-muted">{audience.intro}</p>
                {/* One column on phones, two on tablets, four on wide screens. */}
                <ul className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  {audience.features.map((feature) => (
                    <li key={feature.title} className="rounded-card border border-border border-t-4 border-t-primary bg-background p-5">
                      <h3 className="font-semibold">{feature.title}</h3>
                      <p className="mt-2 text-sm text-muted">{feature.description}</p>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
            <p className="mt-10 rounded-card border border-border bg-background p-5 text-sm">
              <span className="font-semibold">Are you a head contractor?</span> Signing up creates a
              subcontractor account. Head contractor accounts are set up for you on request.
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
