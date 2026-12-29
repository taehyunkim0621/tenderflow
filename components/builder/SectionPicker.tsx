"use client";

import { useState } from "react";
import { PROPOSAL_SECTIONS, proposalSectionLabels, type ProposalSection } from "@/lib/proposal-sections";

// A client component because the list reorders as you click, before anything is saved.
// The form sends the ticked "section" boxes in the order they appear on screen.
export function SectionPicker({ included }: { included: ProposalSection[] }) {
  // The included ones in their saved order, with each other one slotted back in after the
  // section it usually follows.
  const [order, setOrder] = useState<ProposalSection[]>(() => {
    const all = [...included];
    PROPOSAL_SECTIONS.forEach((section, usual) => {
      if (all.includes(section)) return;
      all.splice(all.indexOf(PROPOSAL_SECTIONS[usual - 1]) + 1, 0, section);
    });
    return all;
  });

  function move(index: number, by: -1 | 1) {
    const next = [...order];
    [next[index], next[index + by]] = [next[index + by], next[index]];
    setOrder(next);
  }

  const arrowClass =
    "h-8 w-8 rounded-md border border-border hover:bg-surface-muted disabled:opacity-30";

  return (
    <ol className="divide-y divide-border">
      {order.map((section, index) => (
        // The key stays with the section, so its tick moves with it.
        <li key={section} className="flex items-center gap-2 py-1.5">
          <label className="flex grow items-center gap-2">
            <input type="checkbox" name="section" value={section} defaultChecked={included.includes(section)} />
            {proposalSectionLabels[section]}
          </label>
          <button type="button" className={arrowClass} disabled={index === 0} onClick={() => move(index, -1)}
            aria-label={`Move ${proposalSectionLabels[section]} up`}>↑</button>
          <button type="button" className={arrowClass} disabled={index === order.length - 1} onClick={() => move(index, 1)}
            aria-label={`Move ${proposalSectionLabels[section]} down`}>↓</button>
        </li>
      ))}
    </ol>
  );
}
