"use client";

import { useEffect, useRef, useState } from "react";
import { proposalChecks, type ProposalFacts, type ProposalFormValues } from "@/lib/proposal-checks";
import type { ProposalSection } from "@/lib/proposal-sections";

// Which section each kind of tick belongs to.
const SECTION_FOR: Record<string, ProposalSection | undefined> = {
  personId: "TEAM",
  projectId: "PAST_PROJECTS",
  documentId: "INSURANCES",
};

function read(form: HTMLFormElement): ProposalFormValues {
  const data = new FormData(form);
  const text = (name: string) => String(data.get(name) ?? "");
  const all = (name: string) => data.getAll(name).map(String);
  return {
    clientName: text("clientName"),
    sections: all("section") as ProposalSection[],
    coverLetter: text("coverLetter"),
    approach: text("approach"),
    proposalDate: text("proposalDate"),
    validityDays: Number(text("validityDays")) || 0,
    personIds: all("personId"),
    projectIds: all("projectId"),
    documentIds: all("documentId"),
  };
}

// The checklist, updated as you type and tick. It sits inside the proposal form.
// "compact" is the one-line version beside the Save button.
export function ProposalChecks({ saved, facts, compact = false }: {
  saved: ProposalFormValues;
  facts: ProposalFacts;
  compact?: boolean;
}) {
  const [values, setValues] = useState(saved);
  const [edited, setEdited] = useState(false);
  const marker = useRef<HTMLDivElement>(null);

  // An effect because we subscribe to something outside React: the form's own events.
  useEffect(() => {
    const form = marker.current?.closest("form");
    if (!form) return;
    function update(event: Event) {
      // Boxes with no name (the new file's title) are not part of the proposal.
      const changed = event.target as HTMLInputElement;
      if (!changed.name) return;
      // Ticking a person, project or certificate means you want it in the PDF, so its
      // section is switched on. (The full box does this; the small copy only reads.)
      const section = SECTION_FOR[changed.name];
      if (!compact && section && changed.checked) {
        const box = form!.querySelector<HTMLInputElement>(`input[name="section"][value="${section}"]`);
        if (box) box.checked = true;
      }
      setValues(read(form!));
      setEdited(true);
    }
    form.addEventListener("input", update);
    form.addEventListener("change", update);
    return () => {
      form.removeEventListener("input", update);
      form.removeEventListener("change", update);
    };
  }, [compact]);

  const warnings = proposalChecks(values, facts);
  const passed = warnings.length === 0;
  const tone = passed ? "bg-status-quoted-bg text-status-quoted-fg" : "bg-status-closing-bg text-status-closing-fg";
  const summary = passed
    ? "✓ All checks pass"
    : `${warnings.length} ${warnings.length === 1 ? "thing" : "things"} to check`;

  if (compact) {
    return (
      <div ref={marker} className={`rounded-full px-3 py-1 text-xs font-semibold ${tone}`}>
        {summary}
        {edited && " · not saved yet"}
      </div>
    );
  }
  return (
    <div ref={marker} role="status" className={`rounded-card border border-border p-4 text-sm ${tone}`}>
      <h2 className="font-semibold">{summary}</h2>
      {!passed && (
        <ul className="mt-1 list-disc pl-5">
          {warnings.map((warning) => <li key={warning}>{warning}</li>)}
        </ul>
      )}
      {edited && <p className="mt-1">Save the proposal to keep your changes. The PDF uses what is saved.</p>}
    </div>
  );
}
