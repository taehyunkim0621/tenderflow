"use client"; // it remembers whether the menu is open, which happens in the browser

import { useState, type ReactNode } from "react";

// On a phone, the header links sit behind a "Menu" button. On wider screens they are a row.
export function MobileMenu({ unread, children }: { unread: number; children: ReactNode }) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="rounded-md border border-border px-3 py-2 sm:hidden"
      >
        {open ? "Close" : "Menu"}
        {/* So unread notifications show without opening the menu. */}
        {!open && unread > 0 && (
          <span className="ml-1.5 rounded-full bg-primary px-1.5 py-0.5 text-xs text-primary-foreground">
            {unread}
            <span className="sr-only"> unread</span>
          </span>
        )}
      </button>
      {/* "absolute top-full": the open menu hangs below the header, over the page.
          "sm:contents": on wider screens the wrapper takes no part in the layout. */}
      <div
        // Close after choosing something. Clicks on the links "bubble up" to here.
        onClick={(event) => {
          if ((event.target as Element).closest("a, button")) setOpen(false);
        }}
        className={`${open ? "absolute inset-x-0 top-full z-20 flex flex-col items-start border-b border-border bg-surface px-2 py-2 shadow-md" : "hidden"} sm:contents`}
      >
        {children}
      </div>
    </>
  );
}
