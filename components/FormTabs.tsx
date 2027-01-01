"use client"; // it remembers which tab is open, which happens in the browser

import { useState, type ReactNode } from "react";

type Tab = { id: string; label: string; content: ReactNode };

// Which tab was open, by form. Saving starts a form's fields again, and this lets the
// tabs come back where you were. It lives only as long as the page is loaded.
const remembered = new Map<string, string>();

// Tabs INSIDE one long form. The tender pages use links for their tabs, but that loads a
// new page, which would lose what you have typed. Here every panel stays on the page and
// the others are only hidden, so one Save still sends every field.
export function FormTabs({ name, tabs }: { name: string; tabs: Tab[] }) {
  const [current, setCurrent] = useState(() => remembered.get(name) ?? tabs[0].id);

  function show(id: string) {
    remembered.set(name, id);
    setCurrent(id);
  }

  return (
    <div
      // A browser cannot point at a wrong field in a hidden panel, so Save would seem to do
      // nothing. "invalid" is the event each such field fires: open its tab and show it.
      onInvalidCapture={(event) => {
        const field = event.target as HTMLInputElement;
        const panel = field.closest<HTMLElement>("[data-panel]");
        if (!panel?.hidden) return;
        show(panel.dataset.panel!);
        requestAnimationFrame(() => field.reportValidity());
      }}
    >
      <div role="tablist" className="flex gap-6 overflow-x-auto border-b border-border text-sm font-medium whitespace-nowrap">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={tab.id === current}
            data-keeps-saved // changing tab is not an edit (see ActionForm)
            onClick={() => show(tab.id)}
            className={`border-b-2 py-2.5 ${tab.id === current ? "border-primary text-primary" : "border-transparent text-muted hover:text-foreground"}`}
          >
            {tab.label}
          </button>
        ))}
      </div>
      {tabs.map((tab) => (
        <div key={tab.id} role="tabpanel" data-panel={tab.id} hidden={tab.id !== current} className="mt-6">
          {/* The spacing sits on an inner box: "flex" here would override "hidden". */}
          <div className="flex flex-col gap-6">{tab.content}</div>
        </div>
      ))}
    </div>
  );
}
