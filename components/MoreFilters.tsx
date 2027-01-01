"use client"; // it remembers whether the filters are open, which happens in the browser

import { useState, type ReactNode } from "react";

// The less used filters, folded behind a button. The fields stay on the page while
// folded, so the form still sends their values.
export function MoreFilters({ count, children }: { count: number; children: ReactNode }) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button" // not a submit button
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="rounded-md border border-border bg-surface px-3 py-2 text-sm font-medium"
      >
        More filters
        {/* So a folded-away filter is never a surprise. */}
        {count > 0 && ` (${count})`} {open ? "▴" : "▾"}
      </button>
      {/* "order-last w-full": the panel drops onto its own line under the row. */}
      <div className={`${open ? "grid" : "hidden"} order-last w-full gap-4 rounded-card border border-border bg-surface p-4 sm:grid-cols-4`}>
        {children}
      </div>
    </>
  );
}
