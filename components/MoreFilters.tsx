"use client"; // it remembers whether the filters are open, which happens in the browser

import { useState, type ReactNode } from "react";

// On a phone, folds the filter fields behind a button. On wider screens they always show.
// The fields stay on the page while folded, so the form still sends their values.
export function MoreFilters({ count, children }: { count: number; children: ReactNode }) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button" // not a submit button
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="rounded-md border border-border px-3 py-2 text-sm font-medium sm:hidden"
      >
        {open ? "Hide filters" : "Filters"}
        {/* So a folded-away filter is never a surprise. */}
        {!open && count > 0 && ` (${count})`}
      </button>
      {/* "contents": the wrapper takes no part in the layout, so the grid is unchanged. */}
      <div className={`${open ? "contents" : "hidden"} sm:contents`}>{children}</div>
    </>
  );
}
