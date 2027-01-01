import Link from "next/link";
import { currentQuotes } from "@/lib/quotes/current";
import type { ReceivedQuote } from "@/lib/quotes/received";
import type { QuoteSelection } from "@/lib/selections";
import type { TenderWithDetails } from "@/lib/tenders";
import { buttonClass } from "@/components/styles";

type Item = { tag: string; text: string; action: string; href: string };

// The things on a published tender that are waiting for the builder. Nothing is stored: the
// list is worked out each time from what the page has already loaded.
export function NeedsAttention({ tender, now, quotes, selections, waitingQuestions, isLive, hasDraftAddendum, proposalStarted, hasResult }: {
  tender: TenderWithDetails;
  now: number;
  quotes: ReceivedQuote[];
  selections: QuoteSelection[];
  waitingQuestions: number;
  isLive: boolean; // open and not past its closing time
  hasDraftAddendum: boolean;
  proposalStarted: boolean;
  hasResult: boolean;
}) {
  const base = `/builder/tenders/${tender.id}`;
  const current = currentQuotes(quotes);
  const items: Item[] = [];

  if (isLive && waitingQuestions > 0) {
    items.push({ tag: "Question", text: `${waitingQuestions} waiting for your answer`, action: "Answer", href: `${base}?tab=questions` });
  }
  if (isLive && hasDraftAddendum) {
    items.push({ tag: "Draft", text: "An addendum has not been issued yet", action: "Open draft", href: `${base}?tab=addenda` });
  }
  for (const pkg of tender.tradePackages) {
    const here = current.filter((quote) => quote.packageId === pkg.id);
    const selection = selections.find((s) => s.packageId === pkg.id);
    const chosen = here.some((quote) => quote.id === selection?.quoteId);
    if (here.length > 0 && !chosen) {
      items.push({
        tag: selection ? "Quote changed" : "Choose",
        text: selection ? `${pkg.name}: the quote in your bid was replaced or withdrawn` : `${pkg.name}: no quote chosen for your bid`,
        action: "See quotes",
        href: `${base}?tab=packages`,
      });
    } else if (here.length === 0 && Date.parse(pkg.quoteDueAt) <= now) {
      items.push({ tag: "No quotes", text: `${pkg.name}: the due date has passed`, action: "See package", href: `${base}?tab=packages` });
    }
  }
  if (!proposalStarted) {
    items.push({ tag: "Not started", text: "Your proposal", action: "Start proposal", href: `${base}/proposal` });
  }
  if (!isLive && !hasResult) {
    items.push({ tag: "Outcome", text: "Record whether you won", action: "Record outcome", href: `${base}/result` });
  }

  return (
    <section className="mt-6 rounded-card border border-border bg-surface p-6 text-sm">
      <h2 className="text-lg font-semibold">Needs your attention</h2>
      {items.length === 0 ? (
        <p className="mt-2 text-muted">Nothing right now.</p>
      ) : (
        <ul className="mt-2 divide-y divide-border">
          {items.map((item) => (
            <li key={item.text} className="flex flex-wrap items-center gap-3 py-2">
              <span className="rounded-full bg-status-closing-bg px-2.5 py-0.5 text-xs font-semibold text-status-closing-fg">{item.tag}</span>
              <span className="grow">{item.text}</span>
              <Link href={item.href} className={buttonClass}>{item.action}</Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
