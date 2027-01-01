import Link from "next/link";

// The tabs on a tender page, used by builders and subcontractors. They are ordinary links
// that change "?tab=" in the address. No browser state is needed, so this stays a server
// component, and a reload or a shared link opens the same tab.
export function TenderTabs({ path, current, tabs }: {
  path: string; // the page's own address
  current: string;
  tabs: { tab: string; label: string }[];
}) {
  return (
    // overflow-x-auto: on a phone the row of tabs scrolls sideways.
    <nav aria-label="Tender sections" className="mt-6 flex gap-6 overflow-x-auto border-b border-border text-sm font-medium whitespace-nowrap">
      {tabs.map(({ tab, label }) => (
        <Link
          key={tab}
          href={`${path}?tab=${tab}`}
          scroll={false} // stay where you are on the page
          aria-current={tab === current ? "page" : undefined}
          className={`border-b-2 py-2.5 ${tab === current ? "border-primary text-primary" : "border-transparent text-muted hover:text-foreground"}`}
        >
          {label}
        </Link>
      ))}
    </nav>
  );
}
